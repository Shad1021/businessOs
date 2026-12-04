import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { assertWithinLimit } from "@/lib/billing/entitlements";
import { emitEvent } from "@/lib/automation/events";
import { logActivity } from "./activity";

const text = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const customerInputSchema = z.object({
  type: z.enum(["INDIVIDUAL", "BUSINESS"]).optional(),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).optional().nullable().or(z.literal("")).transform((v) => (v ? v.toLowerCase() : null)),
  phone: text(30),
  company: text(160),
  address: text(500),
  taxId: text(60),
  notes: text(5000),
  ownerId: z.string().max(40).optional().nullable(),
});

export const customerUpdateSchema = customerInputSchema
  .partial()
  .extend({ archived: z.boolean().optional(), lastContactedAt: z.coerce.date().optional().nullable() })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field must be provided." });

export const customerListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  type: z.enum(["INDIVIDUAL", "BUSINESS"]).optional(),
  status: z.enum(["active", "archived", "all"]).optional().default("active"),
  sort: z.enum(["newest", "oldest", "name"]).optional().default("newest"),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

export function customerWhere(workspaceId: string, q: z.infer<typeof customerListSchema>): Prisma.CustomerWhereInput {
  const search = q.search;
  return {
    workspaceId,
    ...(q.status === "active" ? { archivedAt: null } : q.status === "archived" ? { archivedAt: { not: null } } : {}),
    ...(q.type ? { type: q.type } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { company: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            { phone: { contains: search } },
          ],
        }
      : {}),
  };
}

export async function listCustomers(workspaceId: string, q: z.infer<typeof customerListSchema>) {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 20)));
  const where = customerWhere(workspaceId, q);
  const orderBy: Prisma.CustomerOrderByWithRelationInput =
    q.sort === "name" ? { name: "asc" } : q.sort === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" };
  const [customers, total] = await db.$transaction([
    db.customer.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit }),
    db.customer.count({ where }),
  ]);
  return { customers, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

async function assertMember(workspaceId: string, userId: string | null | undefined) {
  if (!userId) return;
  const member = await db.workspaceMember.findFirst({ where: { workspaceId, userId }, select: { id: true } });
  if (!member) throw new ApiError(400, "The selected team member is not part of this workspace.");
}

export async function createCustomer(ctx: Pick<WorkspaceContext, "workspaceId" | "userId">, input: z.infer<typeof customerInputSchema>, depth = 0) {
  await assertWithinLimit(ctx.workspaceId, "customers");
  await assertMember(ctx.workspaceId, input.ownerId);
  const customer = await db.$transaction(async (tx) => {
    const created = await tx.customer.create({
      data: { ...input, type: input.type ?? (input.company ? "BUSINESS" : "INDIVIDUAL"), workspaceId: ctx.workspaceId },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "CUSTOMER_CREATED", type: "Customer", id: created.id, details: { name: created.name } }, tx);
    await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: created.id, type: "CREATED", body: "Customer record created." }, tx);
    return created;
  });
  await emitEvent(ctx.workspaceId, "customer.created", { customerId: customer.id, name: customer.name, email: customer.email ?? null }, depth);
  return customer;
}

export async function getCustomerOrThrow(workspaceId: string, id: string) {
  const customer = await db.customer.findFirst({ where: { id, workspaceId } });
  if (!customer) throw new ApiError(404, "Customer not found.");
  return customer;
}

export async function updateCustomer(ctx: WorkspaceContext, id: string, input: z.infer<typeof customerUpdateSchema>) {
  const existing = await getCustomerOrThrow(ctx.workspaceId, id);
  const { archived, ...fields } = input;
  if (archived !== undefined) {
    if (!can(ctx.role, "customers.archive")) throw new ApiError(403, "You do not have permission to archive customers.");
  }
  await assertMember(ctx.workspaceId, fields.ownerId);
  return db.$transaction(async (tx) => {
    const updated = await tx.customer.update({
      where: { id: existing.id },
      data: { ...fields, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) },
    });
    const action = archived === true ? "CUSTOMER_ARCHIVED" : archived === false ? "CUSTOMER_RESTORED" : "CUSTOMER_UPDATED";
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action, type: "Customer", id: updated.id }, tx);
    if (archived !== undefined) {
      await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: updated.id, type: "STATUS", body: archived ? "Customer archived." : "Customer restored." }, tx);
    }
    return updated;
  });
}

export async function addCustomerNote(ctx: WorkspaceContext, id: string, body: string) {
  const customer = await getCustomerOrThrow(ctx.workspaceId, id);
  const note = await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: customer.id, type: "NOTE", body });
  return note;
}

export async function logCustomerContact(ctx: WorkspaceContext, id: string, channel: string, body: string) {
  const customer = await getCustomerOrThrow(ctx.workspaceId, id);
  return db.$transaction(async (tx) => {
    await tx.customer.update({ where: { id: customer.id }, data: { lastContactedAt: new Date() } });
    return logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: customer.id, type: `CONTACT_${channel}`, body }, tx);
  });
}

export async function getCustomerProfile(workspaceId: string, id: string) {
  const customer = await getCustomerOrThrow(workspaceId, id);
  const [documents, payments, activities, balances, conversations] = await Promise.all([
    db.businessDocument.findMany({
      where: { workspaceId, customerId: id, type: { in: ["QUOTATION", "INVOICE"] } },
      orderBy: { issueDate: "desc" },
      take: 50,
      select: { id: true, type: true, number: true, status: true, total: true, amountPaid: true, currency: true, issueDate: true, dueDate: true },
    }),
    db.payment.findMany({
      where: { workspaceId, customerId: id },
      orderBy: { paidAt: "desc" },
      take: 50,
      select: { id: true, receiptNumber: true, amount: true, currency: true, method: true, paidAt: true, status: true, invoice: { select: { id: true, number: true } } },
    }),
    db.activity.findMany({ where: { workspaceId, customerId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.businessDocument.groupBy({
      by: ["currency"],
      where: { workspaceId, customerId: id, type: "INVOICE", status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE", "PAID"] } },
      _sum: { total: true, amountPaid: true },
    }),
    db.conversation.findMany({ where: { workspaceId, customerId: id }, orderBy: { lastMessageAt: "desc" }, take: 10, select: { id: true, channel: true, status: true, lastMessageAt: true, subject: true } }),
  ]);
  return {
    customer,
    documents,
    payments,
    activities,
    conversations,
    balances: balances.map((b) => ({
      currency: b.currency,
      invoiced: b._sum.total ?? new Prisma.Decimal(0),
      paid: b._sum.amountPaid ?? new Prisma.Decimal(0),
      outstanding: (b._sum.total ?? new Prisma.Decimal(0)).minus(b._sum.amountPaid ?? 0),
    })),
  };
}
