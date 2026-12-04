import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import type { WorkspaceContext } from "@/lib/auth/context";
import { can, type Permission } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/http/errors";
import { formatMoney } from "@/lib/format";
import { effectiveStatus, statusFilter, createDocument } from "@/lib/services/documents";
import { expensesByCategory, financialSummary, monthlySeries, periodRange, salesSummary, topProducts } from "@/lib/services/analytics";
import { lowStockProducts } from "@/lib/services/products";
import { searchChunks } from "@/lib/services/document-intelligence";
import { createCustomer } from "@/lib/services/customers";
import { createLead } from "@/lib/services/leads";
import { createTask } from "@/lib/services/tasks";
import { logActivity } from "@/lib/services/activity";

type Tool<S extends z.ZodTypeAny> = {
  description: string;
  schema: S;
  jsonSchema: Record<string, unknown>;
  permission: Permission;
  /** Write tools are never executed by the model: they become pending actions the user must confirm. */
  write?: { summarize: (input: z.infer<S>, ctx: WorkspaceContext) => Promise<string> | string; execute: (input: z.infer<S>, ctx: WorkspaceContext) => Promise<unknown> };
  run?: (input: z.infer<S>, ctx: WorkspaceContext) => Promise<unknown>;
};

const period = { type: "object", properties: { period: { type: "string", enum: ["today", "week", "month", "last_month", "quarter", "year", "custom"] }, from: { type: "string", description: "YYYY-MM-DD, only for custom" }, to: { type: "string", description: "YYYY-MM-DD, only for custom" } } };
const periodSchema = z.object({ period: z.string().optional(), from: z.string().optional(), to: z.string().optional() });
const money = (v: unknown, c: string) => formatMoney(v as number, c);

function tool<S extends z.ZodTypeAny>(t: Tool<S>) { return t; }

export const TOOLS = {
  search_customers: tool({
    description: "Find customers by name/email/phone/company, by when they were added, or customers not contacted recently.",
    permission: "workspace.view",
    schema: z.object({ query: z.string().max(100).optional(), addedFrom: z.string().optional(), addedTo: z.string().optional(), notContactedForDays: z.number().int().min(1).max(3650).optional(), limit: z.number().int().min(1).max(50).default(20) }),
    jsonSchema: { type: "object", properties: { query: { type: "string" }, addedFrom: { type: "string", description: "YYYY-MM-DD" }, addedTo: { type: "string", description: "YYYY-MM-DD" }, notContactedForDays: { type: "integer" }, limit: { type: "integer" } } },
    run: async (i, ctx) => {
      const where: Prisma.CustomerWhereInput = { workspaceId: ctx.workspaceId, archivedAt: null };
      if (i.query) where.OR = [{ name: { contains: i.query, mode: "insensitive" } }, { email: { contains: i.query, mode: "insensitive" } }, { company: { contains: i.query, mode: "insensitive" } }, { phone: { contains: i.query } }];
      if (i.addedFrom || i.addedTo) where.createdAt = { ...(i.addedFrom ? { gte: new Date(i.addedFrom) } : {}), ...(i.addedTo ? { lte: new Date(`${i.addedTo}T23:59:59`) } : {}) };
      if (i.notContactedForDays) { const cutoff = new Date(Date.now() - i.notContactedForDays * 86_400_000); where.AND = [{ OR: [{ lastContactedAt: null }, { lastContactedAt: { lt: cutoff } }] }, { createdAt: { lt: cutoff } }]; }
      const [rows, total] = await Promise.all([db.customer.findMany({ where, take: i.limit, orderBy: { createdAt: "desc" }, select: { id: true, name: true, company: true, email: true, phone: true, createdAt: true, lastContactedAt: true } }), db.customer.count({ where })]);
      return { total, customers: rows };
    },
  }),
  get_customer: tool({
    description: "Get one customer's details, balance, recent documents and activity.",
    permission: "workspace.view",
    schema: z.object({ customerId: z.string().max(40) }),
    jsonSchema: { type: "object", properties: { customerId: { type: "string" } }, required: ["customerId"] },
    run: async (i, ctx) => {
      const c = await db.customer.findFirst({ where: { id: i.customerId, workspaceId: ctx.workspaceId } });
      if (!c) return { error: "Customer not found." };
      const [docs, activity] = await Promise.all([
        db.businessDocument.findMany({ where: { workspaceId: ctx.workspaceId, customerId: c.id }, orderBy: { issueDate: "desc" }, take: 10, select: { id: true, type: true, number: true, status: true, total: true, amountPaid: true, currency: true, dueDate: true, issueDate: true } }),
        db.activity.findMany({ where: { workspaceId: ctx.workspaceId, customerId: c.id }, orderBy: { createdAt: "desc" }, take: 10, select: { type: true, body: true, createdAt: true } }),
      ]);
      return { customer: c, documents: docs.map((d) => ({ ...d, status: effectiveStatus(d) })), recentActivity: activity };
    },
  }),
  list_invoices: tool({
    description: "List invoices. status: OPEN (unpaid), OVERDUE, PAID, PARTIALLY_PAID, DRAFT, CANCELLED or all.",
    permission: "workspace.view",
    schema: z.object({ status: z.string().optional(), customerId: z.string().optional(), limit: z.number().int().min(1).max(50).default(20) }),
    jsonSchema: { type: "object", properties: { status: { type: "string" }, customerId: { type: "string" }, limit: { type: "integer" } } },
    run: async (i, ctx) => {
      const where: Prisma.BusinessDocumentWhereInput = { workspaceId: ctx.workspaceId, type: "INVOICE", ...(i.customerId ? { customerId: i.customerId } : {}), AND: [statusFilter("INVOICE", i.status?.toUpperCase())] };
      const rows = await db.businessDocument.findMany({ where, orderBy: { dueDate: "asc" }, take: i.limit, select: { id: true, number: true, customerName: true, status: true, total: true, amountPaid: true, currency: true, issueDate: true, dueDate: true } });
      return { count: rows.length, invoices: rows.map((d) => ({ ...d, status: effectiveStatus({ ...d, type: "INVOICE" }), balance: money(d.total.minus(d.amountPaid), d.currency), total: money(d.total, d.currency), link: `/dashboard/invoices/${d.id}` })) };
    },
  }),
  list_quotations: tool({
    description: "List quotations by status (DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED or all).",
    permission: "workspace.view",
    schema: z.object({ status: z.string().optional(), limit: z.number().int().min(1).max(50).default(20) }),
    jsonSchema: { type: "object", properties: { status: { type: "string" }, limit: { type: "integer" } } },
    run: async (i, ctx) => {
      const rows = await db.businessDocument.findMany({ where: { workspaceId: ctx.workspaceId, type: "QUOTATION", AND: [statusFilter("QUOTATION", i.status?.toUpperCase())] }, orderBy: { issueDate: "desc" }, take: i.limit, select: { id: true, number: true, customerName: true, status: true, total: true, currency: true, issueDate: true, dueDate: true } });
      return rows.map((d) => ({ ...d, status: effectiveStatus({ ...d, type: "QUOTATION" }), total: money(d.total, d.currency), link: `/dashboard/quotations/${d.id}` }));
    },
  }),
  list_leads: tool({
    description: "List sales leads. Sort by highest value, soonest follow-up or newest.",
    permission: "workspace.view",
    schema: z.object({ status: z.enum(["open", "won", "lost", "all"]).default("open"), sortBy: z.enum(["value", "followUp", "newest"]).default("value"), limit: z.number().int().min(1).max(50).default(10) }),
    jsonSchema: { type: "object", properties: { status: { type: "string", enum: ["open", "won", "lost", "all"] }, sortBy: { type: "string", enum: ["value", "followUp", "newest"] }, limit: { type: "integer" } } },
    run: async (i, ctx) => {
      const status: Prisma.LeadWhereInput = i.status === "open" ? { status: { notIn: ["WON", "LOST"] } } : i.status === "won" ? { status: "WON" } : i.status === "lost" ? { status: "LOST" } : {};
      const orderBy: Prisma.LeadOrderByWithRelationInput = i.sortBy === "value" ? { value: { sort: "desc", nulls: "last" } } : i.sortBy === "followUp" ? { followUpAt: { sort: "asc", nulls: "last" } } : { createdAt: "desc" };
      const rows = await db.lead.findMany({ where: { workspaceId: ctx.workspaceId, ...status }, orderBy, take: i.limit, include: { stage: { select: { name: true } } } });
      return rows.map((l) => ({ id: l.id, name: l.name, company: l.company, stage: l.stage?.name, value: l.value ? money(l.value, l.currency ?? ctx.workspace.currency) : null, followUpAt: l.followUpAt, source: l.source, link: `/dashboard/leads/${l.id}` }));
    },
  }),
  sales_summary: tool({
    description: "Sales performance for a period: leads created, won/lost, win rate, pipeline value, new customers, quotation acceptance, pipeline by stage, leads by source, best-selling items.",
    permission: "workspace.view",
    schema: periodSchema,
    jsonSchema: period,
    run: async (i, ctx) => {
      const r = periodRange(i.period, i.from, i.to);
      const [sales, products] = await Promise.all([salesSummary(ctx.workspaceId, r.from, r.to), topProducts(ctx.workspaceId, r.from, r.to, ctx.workspace.currency, 5)]);
      return { period: r.label, from: r.from, to: r.to, currency: ctx.workspace.currency, ...sales, topItems: products };
    },
  }),
  financial_summary: tool({
    description: "Money for a period: invoiced, payments collected, approved expenses, outstanding and overdue balances (by currency).",
    permission: "finance.view",
    schema: periodSchema,
    jsonSchema: period,
    run: async (i, ctx) => { const r = periodRange(i.period, i.from, i.to); return { period: r.label, from: r.from, to: r.to, ...(await financialSummary(ctx.workspaceId, r.from, r.to)) }; },
  }),
  expense_summary: tool({
    description: "Approved expenses by category for a period (base currency).",
    permission: "finance.view",
    schema: periodSchema,
    jsonSchema: period,
    run: async (i, ctx) => { const r = periodRange(i.period, i.from, i.to); return { period: r.label, currency: ctx.workspace.currency, categories: await expensesByCategory(ctx.workspaceId, r.from, r.to, ctx.workspace.currency) }; },
  }),
  monthly_trend: tool({
    description: "Month-by-month invoiced, collected, expenses and new customers (base currency). Use to explain changes in revenue.",
    permission: "finance.view",
    schema: z.object({ months: z.number().int().min(2).max(24).default(6) }),
    jsonSchema: { type: "object", properties: { months: { type: "integer" } } },
    run: async (i, ctx) => ({ currency: ctx.workspace.currency, months: (await monthlySeries(ctx.workspaceId, ctx.workspace.currency, i.months)).map((m) => ({ month: m.month.toISOString().slice(0, 7), invoiced: m.invoiced, collected: m.collected, expenses: m.expenses, newCustomers: m.newCustomers })) }),
  }),
  search_products: tool({
    description: "Search products and services with prices and stock, or list low-stock items.",
    permission: "workspace.view",
    schema: z.object({ query: z.string().max(100).optional(), lowStockOnly: z.boolean().optional() }),
    jsonSchema: { type: "object", properties: { query: { type: "string" }, lowStockOnly: { type: "boolean" } } },
    run: async (i, ctx) => {
      if (i.lowStockOnly) return lowStockProducts(ctx.workspaceId, 30);
      return db.product.findMany({ where: { workspaceId: ctx.workspaceId, status: "ACTIVE", ...(i.query ? { OR: [{ name: { contains: i.query, mode: "insensitive" } }, { sku: { contains: i.query, mode: "insensitive" } }] } : {}) }, take: 25, select: { id: true, name: true, type: true, sku: true, price: true, currency: true, unit: true, taxRate: true, trackInventory: true, stockQuantity: true } });
    },
  }),
  search_documents: tool({
    description: "Search the text of uploaded documents (contracts, supplier invoices, receipts…). Returns excerpts with file name and page.",
    permission: "workspace.view",
    schema: z.object({ query: z.string().min(2).max(200) }),
    jsonSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    run: async (i, ctx) => (await searchChunks(ctx.workspaceId, i.query, undefined, 6)).map((h) => ({ file: h.fileName, fileId: h.fileId, page: h.page, section: h.section, excerpt: h.content.slice(0, 700) })),
  }),

  create_customer: tool({
    description: "Propose creating a customer. Requires the user's confirmation.",
    permission: "customers.write",
    schema: z.object({ name: z.string().trim().min(2).max(160), email: z.string().email().optional(), phone: z.string().max(30).optional(), company: z.string().max(160).optional(), notes: z.string().max(2000).optional() }),
    jsonSchema: { type: "object", properties: { name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, company: { type: "string" }, notes: { type: "string" } }, required: ["name"] },
    write: {
      summarize: (i) => `Create customer “${i.name}”${i.company ? ` (${i.company})` : ""}${i.email ? `, ${i.email}` : ""}${i.phone ? `, ${i.phone}` : ""}.`,
      execute: async (i, ctx) => { const c = await createCustomer(ctx, { name: i.name, email: i.email ?? null, phone: i.phone ?? null, company: i.company ?? null, notes: i.notes ?? null, address: null, taxId: null, ownerId: null }); return { id: c.id, link: `/dashboard/customers/${c.id}` }; },
    },
  }),
  create_lead: tool({
    description: "Propose creating a sales lead. Requires confirmation.",
    permission: "leads.write",
    schema: z.object({ name: z.string().trim().min(2).max(160), company: z.string().max(160).optional(), email: z.string().email().optional(), phone: z.string().max(30).optional(), value: z.number().min(0).optional(), source: z.string().max(80).optional(), followUpDate: z.string().optional(), notes: z.string().max(2000).optional() }),
    jsonSchema: { type: "object", properties: { name: { type: "string" }, company: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, value: { type: "number" }, source: { type: "string" }, followUpDate: { type: "string", description: "YYYY-MM-DD" }, notes: { type: "string" } }, required: ["name"] },
    write: {
      summarize: (i, ctx) => `Create lead “${i.name}”${i.company ? ` at ${i.company}` : ""}${i.value ? ` worth ${money(i.value, ctx.workspace.currency)}` : ""}${i.followUpDate ? `, follow up ${i.followUpDate}` : ""}.`,
      execute: async (i, ctx) => { const l = await createLead(ctx, { name: i.name, company: i.company ?? null, email: i.email ?? null, phone: i.phone ?? null, value: i.value ?? null, source: i.source ?? null, notes: i.notes ?? null, followUpAt: i.followUpDate ? new Date(`${i.followUpDate}T09:00:00`) : null, currency: null }); return { id: l.id, link: `/dashboard/leads/${l.id}` }; },
    },
  }),
  create_quotation_draft: tool({
    description: "Propose a DRAFT quotation for an existing customer (never sent automatically). Use product prices from search_products; do not invent prices. Requires confirmation.",
    permission: "documents.write",
    schema: z.object({ customerId: z.string().max(40), title: z.string().max(200).optional(), validDays: z.number().int().min(1).max(365).default(30), lines: z.array(z.object({ productId: z.string().max(40).optional(), description: z.string().min(1).max(500), quantity: z.number().positive(), unitPrice: z.number().min(0), taxRate: z.number().min(0).max(100).optional(), discountRate: z.number().min(0).max(100).optional() })).min(1).max(50) }),
    jsonSchema: { type: "object", properties: { customerId: { type: "string" }, title: { type: "string" }, validDays: { type: "integer" }, lines: { type: "array", items: { type: "object", properties: { productId: { type: "string" }, description: { type: "string" }, quantity: { type: "number" }, unitPrice: { type: "number" }, taxRate: { type: "number" }, discountRate: { type: "number" } }, required: ["description", "quantity", "unitPrice"] } } }, required: ["customerId", "lines"] },
    write: {
      summarize: async (i, ctx) => {
        const c = await db.customer.findFirst({ where: { id: i.customerId, workspaceId: ctx.workspaceId }, select: { name: true } });
        const total = i.lines.reduce((a, l) => a + l.quantity * l.unitPrice * (1 - (l.discountRate ?? 0) / 100) * (1 + (l.taxRate ?? 0) / 100), 0);
        return `Create a draft quotation for ${c?.name ?? "unknown customer"}: ${i.lines.map((l) => `${l.quantity} × ${l.description} @ ${money(l.unitPrice, ctx.workspace.currency)}`).join("; ")} — about ${money(total, ctx.workspace.currency)}.`;
      },
      execute: async (i, ctx) => { const d = await createDocument(ctx, "QUOTATION", { customerId: i.customerId, title: i.title ?? null, dueDate: new Date(Date.now() + i.validDays * 86_400_000), notes: null, terms: null, lines: i.lines.map((l) => ({ productId: l.productId ?? null, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discountRate: l.discountRate ?? 0, taxRate: l.taxRate ?? 0 })) }); return { id: d.id, link: `/dashboard/quotations/${d.id}` }; },
    },
  }),
  create_task: tool({
    description: "Propose a follow-up task. Requires confirmation.",
    permission: "tasks.write",
    schema: z.object({ title: z.string().min(2).max(200), dueDate: z.string().optional(), customerId: z.string().optional(), leadId: z.string().optional(), description: z.string().max(2000).optional() }),
    jsonSchema: { type: "object", properties: { title: { type: "string" }, dueDate: { type: "string", description: "YYYY-MM-DD" }, customerId: { type: "string" }, leadId: { type: "string" }, description: { type: "string" } }, required: ["title"] },
    write: {
      summarize: (i) => `Create task “${i.title}”${i.dueDate ? ` due ${i.dueDate}` : ""}.`,
      execute: async (i, ctx) => { const t = await createTask(ctx, { title: i.title, description: i.description ?? null, dueAt: i.dueDate ? new Date(`${i.dueDate}T09:00:00`) : null, assigneeId: ctx.userId, customerId: i.customerId ?? null, leadId: i.leadId ?? null, documentId: null }); return { id: t.id, link: "/dashboard/tasks" }; },
    },
  }),
  add_note: tool({
    description: "Propose adding an internal note to a customer or lead timeline. Requires confirmation.",
    permission: "customers.write",
    schema: z.object({ customerId: z.string().optional(), leadId: z.string().optional(), body: z.string().min(1).max(4000) }),
    jsonSchema: { type: "object", properties: { customerId: { type: "string" }, leadId: { type: "string" }, body: { type: "string" } }, required: ["body"] },
    write: {
      summarize: (i) => `Add note: “${i.body.slice(0, 160)}${i.body.length > 160 ? "…" : ""}”`,
      execute: async (i, ctx) => {
        if (i.customerId && !(await db.customer.findFirst({ where: { id: i.customerId, workspaceId: ctx.workspaceId } }))) throw new ApiError(404, "Customer not found.");
        if (i.leadId && !(await db.lead.findFirst({ where: { id: i.leadId, workspaceId: ctx.workspaceId } }))) throw new ApiError(404, "Lead not found.");
        if (!i.customerId && !i.leadId) throw new ApiError(400, "Specify a customer or lead.");
        await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: i.customerId ?? null, leadId: i.leadId ?? null, type: "NOTE", body: i.body });
        return { saved: true };
      },
    },
  }),
};

export type ToolName = keyof typeof TOOLS;

/** Type-erased view of a tool: inputs are validated with `schema` before `run`/`execute` is called. */
export type AnyTool = {
  description: string;
  schema: z.ZodTypeAny;
  jsonSchema: Record<string, unknown>;
  permission: Permission;
  write?: { summarize: (input: unknown, ctx: WorkspaceContext) => Promise<string> | string; execute: (input: unknown, ctx: WorkspaceContext) => Promise<unknown> };
  run?: (input: unknown, ctx: WorkspaceContext) => Promise<unknown>;
};
const ERASED = TOOLS as unknown as Record<string, AnyTool>;

export function toolDefinitions(ctx: WorkspaceContext) {
  return Object.entries(ERASED)
    .filter(([, t]) => can(ctx.role, t.permission))
    .map(([name, t]) => ({ name, description: t.description, inputSchema: t.jsonSchema }));
}

export function getTool(name: string) {
  return Object.prototype.hasOwnProperty.call(ERASED, name) ? ERASED[name] : undefined;
}
