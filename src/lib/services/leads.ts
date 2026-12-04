import type { LeadStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { emitEvent } from "@/lib/automation/events";
import { logActivity } from "./activity";
import { createCustomer } from "./customers";
import { ensureWorkspaceDefaults } from "./workspace";

const text = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const leadInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).optional().nullable().or(z.literal("")).transform((v) => (v ? v.toLowerCase() : null)),
  phone: text(30),
  company: text(160),
  source: text(80),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  value: z.coerce.number().min(0).max(1e12).optional().nullable(),
  currency: z.string().trim().length(3).toUpperCase().optional().nullable(),
  notes: text(5000),
  followUpAt: z.coerce.date().optional().nullable(),
  assignedToId: z.string().max(40).optional().nullable(),
  stageId: z.string().max(40).optional().nullable(),
});

export const leadUpdateSchema = leadInputSchema.partial().extend({ lostReason: text(500) }).strict();

export const leadListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  stageId: z.string().max(40).optional(),
  status: z.enum(["open", "won", "lost", "all"]).optional().default("open"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  assignedToId: z.string().max(40).optional(),
  due: z.enum(["overdue", "today", "week"]).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

export async function getStages(workspaceId: string) {
  let stages = await db.pipelineStage.findMany({ where: { workspaceId }, orderBy: { position: "asc" } });
  if (!stages.length) {
    await ensureWorkspaceDefaults(workspaceId);
    stages = await db.pipelineStage.findMany({ where: { workspaceId }, orderBy: { position: "asc" } });
  }
  return stages;
}

async function assertMember(workspaceId: string, userId: string | null | undefined) {
  if (!userId) return;
  const member = await db.workspaceMember.findFirst({ where: { workspaceId, userId }, select: { id: true } });
  if (!member) throw new ApiError(400, "The selected team member is not part of this workspace.");
}

async function resolveStage(workspaceId: string, stageId: string | null | undefined) {
  const stages = await getStages(workspaceId);
  if (!stageId) return stages[0];
  const stage = stages.find((s) => s.id === stageId);
  if (!stage) throw new ApiError(400, "Pipeline stage not found.");
  return stage;
}

export function leadWhere(workspaceId: string, q: z.infer<typeof leadListSchema>): Prisma.LeadWhereInput {
  const now = new Date();
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
  const week = new Date(now.getTime() + 7 * 86_400_000);
  const statusFilter: Prisma.LeadWhereInput =
    q.status === "open" ? { status: { notIn: ["WON", "LOST"] } } : q.status === "won" ? { status: "WON" } : q.status === "lost" ? { status: "LOST" } : {};
  return {
    workspaceId,
    ...statusFilter,
    ...(q.stageId ? { stageId: q.stageId } : {}),
    ...(q.priority ? { priority: q.priority } : {}),
    ...(q.assignedToId ? { assignedToId: q.assignedToId } : {}),
    ...(q.due === "overdue" ? { followUpAt: { lt: now } } : q.due === "today" ? { followUpAt: { lte: endOfDay } } : q.due === "week" ? { followUpAt: { lte: week } } : {}),
    ...(q.search
      ? { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { company: { contains: q.search, mode: "insensitive" } }, { email: { contains: q.search, mode: "insensitive" } }, { phone: { contains: q.search } }] }
      : {}),
  };
}

export async function listLeads(workspaceId: string, q: z.infer<typeof leadListSchema>) {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(200, Math.max(1, Math.floor(q.limit || 50)));
  const where = leadWhere(workspaceId, q);
  const [leads, total] = await db.$transaction([
    db.lead.findMany({ where, orderBy: [{ followUpAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], skip: (page - 1) * limit, take: limit, include: { stage: { select: { id: true, name: true } } } }),
    db.lead.count({ where }),
  ]);
  return { leads, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function getLeadOrThrow(workspaceId: string, id: string) {
  const lead = await db.lead.findFirst({ where: { id, workspaceId }, include: { stage: true } });
  if (!lead) throw new ApiError(404, "Lead not found.");
  return lead;
}

export async function createLead(ctx: Pick<WorkspaceContext, "workspaceId" | "userId"> & { workspace?: { currency: string } }, input: z.infer<typeof leadInputSchema>, depth = 0) {
  await assertMember(ctx.workspaceId, input.assignedToId);
  const stage = await resolveStage(ctx.workspaceId, input.stageId);
  const lead = await db.$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        ...input,
        workspaceId: ctx.workspaceId,
        stageId: stage.id,
        status: stage.status,
        currency: input.currency ?? ctx.workspace?.currency ?? "UGX",
        closedAt: stage.status === "WON" || stage.status === "LOST" ? new Date() : null,
      },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "LEAD_CREATED", type: "Lead", id: created.id, details: { name: created.name } }, tx);
    await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, leadId: created.id, type: "CREATED", body: `Lead created in stage "${stage.name}".` }, tx);
    return created;
  });
  await emitEvent(ctx.workspaceId, "lead.created", { leadId: lead.id, name: lead.name, source: lead.source ?? null, value: lead.value ? Number(lead.value) : null }, depth);
  return lead;
}

export async function updateLead(ctx: Pick<WorkspaceContext, "workspaceId" | "userId">, id: string, input: Partial<z.infer<typeof leadUpdateSchema>>, depth = 0) {
  const lead = await getLeadOrThrow(ctx.workspaceId, id);
  await assertMember(ctx.workspaceId, input.assignedToId);
  let stageChange: { name: string; status: LeadStatus } | null = null;
  const data: Prisma.LeadUpdateInput = { ...input };
  delete (data as Record<string, unknown>).stageId;
  if (input.stageId && input.stageId !== lead.stageId) {
    const stage = await resolveStage(ctx.workspaceId, input.stageId);
    stageChange = { name: stage.name, status: stage.status };
    data.stage = { connect: { id: stage.id } };
    data.status = stage.status;
    data.closedAt = stage.status === "WON" || stage.status === "LOST" ? new Date() : null;
  }
  const updated = await db.$transaction(async (tx) => {
    const u = await tx.lead.update({ where: { id: lead.id }, data });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "LEAD_UPDATED", type: "Lead", id: lead.id, details: { fields: Object.keys(input) } }, tx);
    if (stageChange) {
      await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, leadId: lead.id, type: "STAGE", body: `Moved from "${lead.stage?.name ?? "—"}" to "${stageChange.name}".` }, tx);
    }
    if (input.assignedToId !== undefined && input.assignedToId !== lead.assignedToId) {
      const user = input.assignedToId ? await tx.user.findUnique({ where: { id: input.assignedToId }, select: { name: true } }) : null;
      await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, leadId: lead.id, type: "ASSIGNED", body: user ? `Assigned to ${user.name}.` : "Unassigned." }, tx);
    }
    return u;
  });
  if (stageChange) {
    await emitEvent(ctx.workspaceId, "lead.stage_changed", { leadId: lead.id, name: lead.name, stage: stageChange.name, status: stageChange.status }, depth);
  }
  return updated;
}

export async function deleteLead(ctx: WorkspaceContext, id: string) {
  const lead = await getLeadOrThrow(ctx.workspaceId, id);
  await db.$transaction(async (tx) => {
    await tx.lead.delete({ where: { id: lead.id } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "LEAD_DELETED", type: "Lead", id: lead.id, details: { name: lead.name } }, tx);
  });
}

/** Converts a lead into a customer (or links an existing one) and marks it won. */
export async function convertLead(ctx: WorkspaceContext, id: string) {
  const lead = await getLeadOrThrow(ctx.workspaceId, id);
  if (lead.convertedCustomerId) {
    const existing = await db.customer.findFirst({ where: { id: lead.convertedCustomerId, workspaceId: ctx.workspaceId } });
    if (existing) return { customer: existing, created: false };
  }
  let customer = lead.email
    ? await db.customer.findFirst({ where: { workspaceId: ctx.workspaceId, email: lead.email, archivedAt: null } })
    : null;
  const created = !customer;
  if (!customer) {
    customer = await createCustomer(ctx, {
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      company: lead.company,
      type: lead.company ? "BUSINESS" : "INDIVIDUAL",
      notes: lead.notes,
      address: null,
      taxId: null,
      ownerId: lead.assignedToId,
    });
  }
  const stages = await getStages(ctx.workspaceId);
  const won = stages.find((s) => s.status === "WON");
  await db.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: { convertedCustomerId: customer!.id, convertedAt: new Date(), status: "WON", closedAt: lead.closedAt ?? new Date(), ...(won ? { stageId: won.id } : {}) },
    });
    await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, leadId: lead.id, type: "CONVERTED", body: `Converted to customer ${customer!.name}.` }, tx);
    await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: customer!.id, type: "CONVERTED", body: `Converted from lead${lead.source ? ` (source: ${lead.source})` : ""}.` }, tx);
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "LEAD_CONVERTED", type: "Lead", id: lead.id, details: { customerId: customer!.id } }, tx);
  });
  return { customer, created };
}

// ── Pipeline stage configuration ─────────────────────────────

export const stageInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]),
  probability: z.coerce.number().int().min(0).max(100),
});

export async function createStage(ctx: WorkspaceContext, input: z.infer<typeof stageInputSchema>) {
  const stages = await getStages(ctx.workspaceId);
  if (stages.length >= 20) throw new ApiError(400, "A pipeline can have at most 20 stages.");
  return db.pipelineStage.create({ data: { ...input, workspaceId: ctx.workspaceId, position: stages.length } });
}

export async function updateStage(ctx: WorkspaceContext, id: string, input: Partial<z.infer<typeof stageInputSchema>>) {
  const stage = await db.pipelineStage.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!stage) throw new ApiError(404, "Stage not found.");
  return db.$transaction(async (tx) => {
    const updated = await tx.pipelineStage.update({ where: { id }, data: input });
    if (input.status && input.status !== stage.status) await tx.lead.updateMany({ where: { stageId: id }, data: { status: input.status } });
    return updated;
  });
}

export async function reorderStages(ctx: WorkspaceContext, ids: string[]) {
  const stages = await getStages(ctx.workspaceId);
  if (ids.length !== stages.length || !stages.every((s) => ids.includes(s.id))) throw new ApiError(400, "Provide every stage exactly once.");
  await db.$transaction(ids.map((id, position) => db.pipelineStage.update({ where: { id }, data: { position } })));
}

export async function deleteStage(ctx: WorkspaceContext, id: string, moveToId: string) {
  const stages = await getStages(ctx.workspaceId);
  const stage = stages.find((s) => s.id === id);
  const target = stages.find((s) => s.id === moveToId);
  if (!stage || !target || stage.id === target.id) throw new ApiError(400, "Choose a different stage to move this stage's leads to.");
  await db.$transaction(async (tx) => {
    await tx.lead.updateMany({ where: { stageId: id, workspaceId: ctx.workspaceId }, data: { stageId: target.id, status: target.status } });
    await tx.pipelineStage.delete({ where: { id } });
    const remaining = stages.filter((s) => s.id !== id);
    for (const [position, s] of remaining.entries()) await tx.pipelineStage.update({ where: { id: s.id }, data: { position } });
  });
}
