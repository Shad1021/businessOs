import type { AutomationRule, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { enqueueJob } from "@/lib/jobs/queue";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";
import { formatDate, formatMoney } from "@/lib/format";
import { getWorkspacePlan, getUsage } from "@/lib/billing/entitlements";
import { TRIGGERS, type TriggerKey } from "./events";

/** Events produced by automation actions carry depth+1; anything deeper than this is dropped (loop guard). */
export const MAX_DEPTH = 2;
const MAX_RETRIES = 3;

export const conditionSchema = z.object({
  field: z.string().regex(/^[a-zA-Z_.]{1,60}$/),
  op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "exists"]),
  value: z.union([z.string().max(200), z.number()]).optional(),
});

export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create_task"), title: z.string().min(2).max(200), dueInDays: z.number().int().min(0).max(365).default(1), assignTo: z.string().max(40).optional() }),
  z.object({ type: z.literal("assign_lead"), userId: z.string().max(40).optional(), roundRobin: z.boolean().optional() }),
  z.object({ type: z.literal("notify"), roles: z.array(z.enum(["OWNER", "ADMIN", "MANAGER", "STAFF"])).min(1), title: z.string().min(2).max(200), body: z.string().max(1000).optional(), email: z.boolean().optional() }),
  z.object({ type: z.literal("email_customer"), subject: z.string().min(2).max(200), body: z.string().min(2).max(5000) }),
  z.object({ type: z.literal("invoice_reminder") }),
  z.object({ type: z.literal("create_invoice_from_quotation") }),
  z.object({ type: z.literal("add_note"), body: z.string().min(1).max(2000) }),
]);

export type Condition = z.infer<typeof conditionSchema>;
export type Action = z.infer<typeof actionSchema>;

export const ACTION_LABELS: Record<Action["type"], string> = {
  create_task: "Create a follow-up task",
  assign_lead: "Assign the lead",
  notify: "Notify team members",
  email_customer: "Email the customer",
  invoice_reminder: "Send a payment reminder email",
  create_invoice_from_quotation: "Create a draft invoice from the quotation",
  add_note: "Add a note to the customer/lead",
};

/** Which actions make sense for which triggers (validated server-side). */
export const ACTIONS_FOR_TRIGGER: Record<TriggerKey, Action["type"][]> = {
  "customer.created": ["create_task", "notify", "email_customer", "add_note"],
  "lead.created": ["assign_lead", "create_task", "notify", "add_note"],
  "lead.stage_changed": ["assign_lead", "create_task", "notify", "add_note"],
  "quotation.accepted": ["create_invoice_from_quotation", "create_task", "notify", "add_note"],
  "invoice.issued": ["create_task", "notify", "add_note"],
  "invoice.overdue": ["invoice_reminder", "create_task", "notify", "add_note"],
  "payment.recorded": ["notify", "create_task", "add_note"],
  "product.low_stock": ["notify", "create_task"],
  "conversation.message_received": ["notify", "create_task"],
};

/** Reads a dotted path using own properties only (no prototype access). */
function lookup(data: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((o, p) => (o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, p) ? (o as Record<string, unknown>)[p] : undefined), data);
}

export function render(template: string, data: Record<string, unknown>) {
  return template.replace(/\{\{\s*([a-zA-Z_.]+)\s*\}\}/g, (_, k: string) => {
    const v = lookup(data, k);
    return v === undefined || v === null ? "" : String(v);
  });
}

export function matches(conditions: Condition[], data: Record<string, unknown>) {
  return conditions.every((c) => {
    const v = lookup(data, c.field);
    if (c.op === "exists") return v !== undefined && v !== null && v !== "";
    if (v === undefined || v === null) return false;
    const n = Number(v), t = Number(c.value);
    switch (c.op) {
      case "eq": return String(v).toLowerCase() === String(c.value ?? "").toLowerCase();
      case "neq": return String(v).toLowerCase() !== String(c.value ?? "").toLowerCase();
      case "contains": return String(v).toLowerCase().includes(String(c.value ?? "").toLowerCase());
      case "gt": return n > t;
      case "gte": return n >= t;
      case "lt": return n < t;
      case "lte": return n <= t;
    }
  });
}

type EventData = Record<string, unknown> & { customerId?: string | null; leadId?: string; documentId?: string; productId?: string; conversationId?: string };
type LogEntry = { action: number; type: string; status: "done" | "skipped" | "failed"; message: string };

async function executeAction(rule: AutomationRule, action: Action, data: EventData, depth: number): Promise<string> {
  const ws = rule.workspaceId;
  const sys = { workspaceId: ws, userId: null as string | null };
  switch (action.type) {
    case "create_task": {
      const { createTask } = await import("@/lib/services/tasks");
      let assignee = action.assignTo ?? null;
      if (assignee === "lead_owner" && data.leadId) assignee = (await db.lead.findFirst({ where: { id: data.leadId, workspaceId: ws } }))?.assignedToId ?? null;
      if (assignee && !(await db.workspaceMember.findFirst({ where: { workspaceId: ws, userId: assignee } }))) assignee = null;
      const t = await createTask(sys, {
        title: render(action.title, data), description: `Created by automation “${rule.name}”.`, dueAt: new Date(Date.now() + action.dueInDays * 86_400_000), assigneeId: assignee,
        customerId: typeof data.customerId === "string" ? data.customerId : null, leadId: data.leadId ?? null, documentId: data.documentId ?? null,
      }, "AUTOMATION");
      return `Task created (${t.id}).`;
    }
    case "assign_lead": {
      if (!data.leadId) return "skip:No lead in this event.";
      let userId = action.userId;
      if (action.roundRobin || !userId) {
        const members = await db.workspaceMember.findMany({ where: { workspaceId: ws, role: { in: ["STAFF", "MANAGER"] } }, orderBy: { createdAt: "asc" }, select: { userId: true } });
        const pool = members.length ? members : await db.workspaceMember.findMany({ where: { workspaceId: ws }, select: { userId: true } });
        const counts = await db.lead.groupBy({ by: ["assignedToId"], where: { workspaceId: ws, status: { notIn: ["WON", "LOST"] }, assignedToId: { in: pool.map((p) => p.userId) } }, _count: true });
        const load = new Map(counts.map((c) => [c.assignedToId, c._count]));
        userId = pool.sort((a, b) => (load.get(a.userId) ?? 0) - (load.get(b.userId) ?? 0))[0]?.userId;
      }
      if (!userId) return "skip:No team member available.";
      const { updateLead } = await import("@/lib/services/leads");
      await updateLead(sys as { workspaceId: string; userId: string }, data.leadId, { assignedToId: userId }, depth + 1);
      const { notifyUser } = await import("@/lib/services/notifications");
      await notifyUser(ws, userId, { type: "LEAD_ASSIGNED", title: `New lead assigned: ${String(data.name ?? "")}`, link: `/dashboard/leads/${data.leadId}` });
      return `Lead assigned to ${userId}.`;
    }
    case "notify": {
      const { notifyRoles } = await import("@/lib/services/notifications");
      await notifyRoles(ws, action.roles, { type: "AUTOMATION", title: render(action.title, data), body: action.body ? render(action.body, data) : undefined, email: action.email, link: linkFor(data) });
      return `Notified ${action.roles.join(", ")}.`;
    }
    case "email_customer": {
      if (!data.customerId) return "skip:No customer in this event.";
      const customer = await db.customer.findFirst({ where: { id: String(data.customerId), workspaceId: ws } });
      if (!customer?.email) return "skip:Customer has no email address.";
      const workspace = await db.workspace.findUniqueOrThrow({ where: { id: ws } });
      const ctx = { ...data, customer: { name: customer.name }, workspace: { name: workspace.name } };
      await queueEmail({ to: customer.email, workspaceId: ws, template: "automation", content: templates.custom({ workspace: workspace.name, subject: render(action.subject, ctx), body: render(action.body, ctx) }) });
      return `Email queued to ${customer.email}.`;
    }
    case "invoice_reminder": {
      if (!data.documentId) return "skip:No invoice in this event.";
      const inv = await db.businessDocument.findFirst({ where: { id: data.documentId, workspaceId: ws, type: "INVOICE" }, include: { workspace: true } });
      if (!inv || !["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status)) return "skip:Invoice is no longer unpaid.";
      if (!inv.customerEmail) return "skip:Customer has no email address.";
      await queueEmail({ to: inv.customerEmail, workspaceId: ws, template: "invoice-reminder", content: templates.invoiceReminder({ workspace: inv.workspace.name, number: inv.number, balance: formatMoney(inv.total.minus(inv.amountPaid), inv.currency), dueDate: formatDate(inv.dueDate), url: appUrl(`/share/${inv.shareToken}`) }) });
      return `Reminder queued to ${inv.customerEmail}.`;
    }
    case "create_invoice_from_quotation": {
      if (!data.documentId) return "skip:No quotation in this event.";
      const { convertQuotationToInvoice } = await import("@/lib/services/documents");
      const inv = await convertQuotationToInvoice(sys as { workspaceId: string; userId: string }, data.documentId);
      return `Draft invoice ${inv.id} created (not issued).`;
    }
    case "add_note": {
      const { logActivity } = await import("@/lib/services/activity");
      if (!data.customerId && !data.leadId) return "skip:No customer or lead in this event.";
      await logActivity({ workspaceId: ws, customerId: typeof data.customerId === "string" ? data.customerId : null, leadId: data.leadId ?? null, type: "AUTOMATION", body: render(action.body, data) });
      return "Note added.";
    }
  }
}

function linkFor(d: EventData) {
  if (d.leadId) return `/dashboard/leads/${d.leadId}`;
  if (d.documentId) return `/dashboard/invoices/${d.documentId}`;
  if (d.conversationId) return `/dashboard/inbox?c=${d.conversationId}`;
  if (d.productId) return "/dashboard/products?stock=low";
  if (d.customerId) return `/dashboard/customers/${d.customerId}`;
  return "/dashboard";
}

async function runActions(runId: string) {
  const run = await db.automationRun.findUniqueOrThrow({ where: { id: runId }, include: { rule: true } });
  const actions = z.array(actionSchema).parse(run.rule.actions);
  const previous = (run.log as LogEntry[]) ?? [];
  const log: LogEntry[] = [...previous.filter((l) => l.status !== "failed")];
  const done = new Set(log.filter((l) => l.status === "done" || l.status === "skipped").map((l) => l.action));
  let failed: string | null = null;
  for (const [index, action] of actions.entries()) {
    if (done.has(index)) continue; // retries never repeat completed actions
    try {
      const message = await executeAction(run.rule, action, run.event as EventData, run.depth);
      log.push({ action: index, type: action.type, status: message.startsWith("skip:") ? "skipped" : "done", message: message.replace(/^skip:/, "") });
    } catch (error) {
      failed = error instanceof Error ? error.message : String(error);
      log.push({ action: index, type: action.type, status: "failed", message: failed.slice(0, 500) });
      break;
    }
  }
  await db.automationRun.update({ where: { id: runId }, data: { status: failed ? "FAILED" : "SUCCEEDED", log: log as unknown as Prisma.InputJsonValue, error: failed, finishedAt: new Date() } });
  if (failed && run.attempts < MAX_RETRIES) {
    await enqueueJob("automation.retry", { runId }, { workspaceId: run.workspaceId, runAt: new Date(Date.now() + 5 * 60_000 * run.attempts), dedupeKey: `automation-retry:${runId}:${run.attempts}` });
  }
}

/** Job handler: evaluates every enabled rule for the event's trigger. */
export async function handleEvent(payload: { workspaceId: string; trigger: TriggerKey; data: EventData; depth: number }) {
  if (!(payload.trigger in TRIGGERS)) return;
  const rules = await db.automationRule.findMany({ where: { workspaceId: payload.workspaceId, trigger: payload.trigger, enabled: true } });
  if (!rules.length) return;
  // Rules kept after a downgrade stay paused while the plan does not include automations.
  if (!(await getWorkspacePlan(payload.workspaceId)).features.automations) return;
  for (const rule of rules) {
    const conditions = z.array(conditionSchema).safeParse(rule.conditions);
    if (!conditions.success || !matches(conditions.data, payload.data)) continue;
    if (payload.depth > MAX_DEPTH) {
      await db.automationRun.create({ data: { workspaceId: rule.workspaceId, ruleId: rule.id, status: "SKIPPED", event: payload.data as Prisma.InputJsonValue, depth: payload.depth, error: "Skipped to prevent an automation loop (event was caused by another automation chain).", finishedAt: new Date() } });
      continue;
    }
    // Duplicate-event guard: same rule + same record within 60 seconds runs once.
    const key = payload.data.leadId ?? payload.data.documentId ?? payload.data.customerId ?? payload.data.productId ?? payload.data.conversationId;
    if (key) {
      const recent = await db.automationRun.findFirst({ where: { ruleId: rule.id, startedAt: { gt: new Date(Date.now() - 60_000) }, event: { path: ["__key"], equals: String(key) } } });
      if (recent) continue;
    }
    const plan = await getWorkspacePlan(rule.workspaceId);
    const limit = plan.limits.automationRuns;
    if (limit !== null && (await getUsage(rule.workspaceId)).automationRuns >= limit) {
      await db.automationRun.create({ data: { workspaceId: rule.workspaceId, ruleId: rule.id, status: "SKIPPED", event: payload.data as Prisma.InputJsonValue, depth: payload.depth, error: `Monthly automation limit of the ${plan.name} plan reached.`, finishedAt: new Date() } });
      continue;
    }
    const run = await db.automationRun.create({ data: { workspaceId: rule.workspaceId, ruleId: rule.id, event: { ...payload.data, __key: key ? String(key) : null } as Prisma.InputJsonValue, depth: payload.depth } });
    await runActions(run.id);
  }
}

export async function retryRun(runId: string) {
  const run = await db.automationRun.findUnique({ where: { id: runId } });
  if (!run || run.status !== "FAILED") return;
  await db.automationRun.update({ where: { id: runId }, data: { status: "RUNNING", attempts: { increment: 1 } } });
  await runActions(runId);
}
