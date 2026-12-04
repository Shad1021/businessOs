import { randomUUID } from "node:crypto";
import type { Prisma, WorkspaceRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import { canManageRole, ROLE_LABELS } from "@/lib/auth/permissions";
import type { WorkspaceContext } from "@/lib/auth/context";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";

export const CURRENCIES = ["UGX", "USD", "KES", "TZS", "RWF", "EUR", "GBP"] as const;

export const DEFAULT_STAGES: { name: string; status: "NEW" | "CONTACTED" | "QUALIFIED" | "PROPOSAL" | "WON" | "LOST"; probability: number }[] = [
  { name: "New", status: "NEW", probability: 10 },
  { name: "Contacted", status: "CONTACTED", probability: 20 },
  { name: "Qualified", status: "QUALIFIED", probability: 40 },
  { name: "Proposal", status: "PROPOSAL", probability: 60 },
  { name: "Won", status: "WON", probability: 100 },
  { name: "Lost", status: "LOST", probability: 0 },
];

const DEFAULT_EXPENSE_CATEGORIES = ["Rent", "Utilities", "Salaries", "Transport", "Supplies", "Marketing", "Internet & phone", "Taxes & fees", "Other"];

function slugify(value: string): string {
  return (
    value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "workspace"
  );
}

/** Idempotently creates the per-workspace defaults (pipeline, subscription, support settings, categories). */
export async function ensureWorkspaceDefaults(workspaceId: string, client: Prisma.TransactionClient | typeof db = db) {
  const [stages, subscription, support, categories] = await Promise.all([
    client.pipelineStage.count({ where: { workspaceId } }),
    client.subscription.findUnique({ where: { workspaceId }, select: { id: true } }),
    client.supportSettings.findUnique({ where: { workspaceId }, select: { id: true } }),
    client.expenseCategory.count({ where: { workspaceId } }),
  ]);
  if (!stages) {
    await client.pipelineStage.createMany({
      data: DEFAULT_STAGES.map((s, position) => ({ ...s, position, workspaceId })),
    });
  }
  if (!subscription) await client.subscription.create({ data: { workspaceId, plan: "FREE", status: "ACTIVE" } });
  if (!support) await client.supportSettings.create({ data: { workspaceId, widgetKey: generateToken(18) } });
  if (!categories) {
    await client.expenseCategory.createMany({ data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ workspaceId, name })), skipDuplicates: true });
  }
}

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  industry: z.string().trim().max(80).optional().default("Other"),
  currency: z.enum(CURRENCIES).default("UGX"),
  phone: z.string().trim().max(30).optional().default(""),
});

export async function createWorkspace(userId: string, input: z.infer<typeof createWorkspaceSchema>) {
  const slug = `${slugify(input.name)}-${randomUUID().slice(0, 6)}`;
  return db.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: { name: input.name, slug, industry: input.industry, currency: input.currency, phone: input.phone || null },
    });
    await tx.workspaceMember.create({ data: { workspaceId: workspace.id, userId, role: "OWNER" } });
    await ensureWorkspaceDefaults(workspace.id, tx);
    await audit(
      { workspaceId: workspace.id, userId, action: "WORKSPACE_CREATED", type: "Workspace", id: workspace.id, details: { industry: input.industry, currency: input.currency } },
      tx,
    );
    return workspace;
  });
}

const optional = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const workspaceSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    industry: optional(80),
    currency: z.enum(CURRENCIES),
    timezone: z.string().trim().min(2).max(60),
    email: z.string().trim().email().max(254).optional().nullable().or(z.literal("")).transform((v) => v || null),
    phone: optional(30),
    website: optional(200),
    address: optional(500),
    taxId: optional(60),
    defaultTaxRate: z.coerce.number().min(0).max(100),
    paymentTerms: optional(2000),
    documentFooter: optional(2000),
    quotationPrefix: z.string().trim().regex(/^[A-Z0-9-]{1,10}$/i, "Use letters, numbers or hyphens.").transform((v) => v.toUpperCase()),
    invoicePrefix: z.string().trim().regex(/^[A-Z0-9-]{1,10}$/i, "Use letters, numbers or hyphens.").transform((v) => v.toUpperCase()),
    receiptPrefix: z.string().trim().regex(/^[A-Z0-9-]{1,10}$/i, "Use letters, numbers or hyphens.").transform((v) => v.toUpperCase()),
  })
  .partial();

export async function updateWorkspaceSettings(ctx: WorkspaceContext, input: z.infer<typeof workspaceSettingsSchema>) {
  const workspace = await db.workspace.update({ where: { id: ctx.workspaceId }, data: input });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "WORKSPACE_UPDATED", type: "Workspace", id: ctx.workspaceId, details: { fields: Object.keys(input) } });
  return workspace;
}

export async function switchWorkspace(sessionId: string, userId: string, workspaceId: string) {
  const membership = await db.workspaceMember.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
  if (!membership) throw new ApiError(404, "Workspace not found.");
  await db.session.update({ where: { id: sessionId }, data: { activeWorkspaceId: workspaceId } });
}

export async function listMembers(workspaceId: string) {
  return db.workspaceMember.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
    select: { id: true, role: true, createdAt: true, user: { select: { id: true, name: true, email: true, lastLoginAt: true } } },
  });
}

async function ownerCount(workspaceId: string, tx: Prisma.TransactionClient | typeof db = db) {
  return tx.workspaceMember.count({ where: { workspaceId, role: "OWNER" } });
}

export async function changeMemberRole(ctx: WorkspaceContext, memberId: string, role: WorkspaceRole) {
  const member = await db.workspaceMember.findFirst({ where: { id: memberId, workspaceId: ctx.workspaceId } });
  if (!member) throw new ApiError(404, "Member not found.");
  if (!canManageRole(ctx.role, member.role) || !canManageRole(ctx.role, role)) throw new ApiError(403, "You cannot change this member's role.");
  if (member.role === "OWNER" && role !== "OWNER" && (await ownerCount(ctx.workspaceId)) <= 1) {
    throw new ApiError(400, "A workspace must keep at least one owner.");
  }
  const updated = await db.workspaceMember.update({ where: { id: member.id }, data: { role } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "MEMBER_ROLE_CHANGED", type: "WorkspaceMember", id: member.id, details: { from: member.role, to: role } });
  return updated;
}

export async function removeMember(ctx: WorkspaceContext, memberId: string) {
  const member = await db.workspaceMember.findFirst({ where: { id: memberId, workspaceId: ctx.workspaceId } });
  if (!member) throw new ApiError(404, "Member not found.");
  const self = member.userId === ctx.userId;
  if (!self && !canManageRole(ctx.role, member.role)) throw new ApiError(403, "You cannot remove this member.");
  if (member.role === "OWNER" && (await ownerCount(ctx.workspaceId)) <= 1) throw new ApiError(400, "A workspace must keep at least one owner.");
  await db.$transaction(async (tx) => {
    await tx.workspaceMember.delete({ where: { id: member.id } });
    // The removed user's sessions must stop pointing at this workspace.
    await tx.session.updateMany({ where: { userId: member.userId, activeWorkspaceId: ctx.workspaceId }, data: { activeWorkspaceId: null } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: self ? "MEMBER_LEFT" : "MEMBER_REMOVED", type: "WorkspaceMember", id: member.id }, tx);
  });
}

const INVITE_TTL = 7 * 86_400_000;

export async function createInvitation(ctx: WorkspaceContext, email: string, role: WorkspaceRole) {
  if (!canManageRole(ctx.role, role)) throw new ApiError(403, "You cannot invite members with this role.");
  const existingMember = await db.workspaceMember.findFirst({ where: { workspaceId: ctx.workspaceId, user: { email } } });
  if (existingMember) throw new ApiError(409, "This person is already a member of the workspace.");

  const token = generateToken();
  const invitation = await db.$transaction(async (tx) => {
    await tx.workspaceInvitation.updateMany({
      where: { workspaceId: ctx.workspaceId, email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const created = await tx.workspaceInvitation.create({
      data: { workspaceId: ctx.workspaceId, email, role, tokenHash: hashToken(token), invitedById: ctx.userId, expiresAt: new Date(Date.now() + INVITE_TTL) },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "MEMBER_INVITED", type: "WorkspaceInvitation", id: created.id, details: { email, role } }, tx);
    return created;
  });
  await queueEmail({
    to: email,
    template: "invitation",
    workspaceId: ctx.workspaceId,
    content: templates.invitation({ workspace: ctx.workspace.name, inviter: ctx.session.name, role: ROLE_LABELS[role], url: appUrl(`/invite/${token}`) }),
  });
  return invitation;
}

export async function findInvitationByToken(token: string) {
  const invitation = await db.workspaceInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { workspace: { select: { id: true, name: true } } },
  });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt < new Date()) return null;
  return invitation;
}

export async function acceptInvitation(token: string, user: { userId: string; email: string; sessionId: string }) {
  const invitation = await findInvitationByToken(token);
  if (!invitation) throw new ApiError(400, "This invitation is invalid or has expired.");
  if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new ApiError(403, `This invitation was sent to ${invitation.email}. Sign in with that email address to accept it.`);
  }
  await db.$transaction(async (tx) => {
    const claimed = await tx.workspaceInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (!claimed.count) throw new ApiError(400, "This invitation has already been used.");
    await tx.workspaceMember.upsert({
      where: { userId_workspaceId: { userId: user.userId, workspaceId: invitation.workspaceId } },
      create: { userId: user.userId, workspaceId: invitation.workspaceId, role: invitation.role },
      update: {},
    });
    // Accepting an emailed invitation proves mailbox ownership.
    await tx.user.update({ where: { id: user.userId }, data: { emailVerifiedAt: new Date() } });
    await tx.session.update({ where: { id: user.sessionId }, data: { activeWorkspaceId: invitation.workspaceId } });
    await audit({ workspaceId: invitation.workspaceId, userId: user.userId, action: "INVITATION_ACCEPTED", type: "WorkspaceInvitation", id: invitation.id }, tx);
  });
  return invitation.workspace;
}
