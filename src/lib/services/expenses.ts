import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import { can } from "@/lib/auth/permissions";
import type { WorkspaceContext } from "@/lib/auth/context";
import { PAYMENT_METHODS } from "./payments";

export const expenseInputSchema = z.object({
  categoryId: z.string().max(40).optional().nullable(),
  description: z.string().trim().min(2).max(500),
  vendor: z.string().trim().max(160).optional().nullable().transform((v) => v || null),
  amount: z.coerce.number().positive().max(1e12),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  spentAt: z.coerce.date(),
  method: z.enum(PAYMENT_METHODS).default("CASH"),
  reference: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  receiptFileId: z.string().max(40).optional().nullable(),
});

export const expenseListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().max(40).optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

export function expenseWhere(workspaceId: string, q: z.infer<typeof expenseListSchema>): Prisma.ExpenseWhereInput {
  return {
    workspaceId,
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.from || q.to ? { spentAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    ...(q.search ? { OR: [{ description: { contains: q.search, mode: "insensitive" } }, { vendor: { contains: q.search, mode: "insensitive" } }, { reference: { contains: q.search, mode: "insensitive" } }] } : {}),
  };
}

export async function listExpenses(workspaceId: string, q: z.infer<typeof expenseListSchema>) {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 25)));
  const where = expenseWhere(workspaceId, q);
  const [expenses, total, sums] = await Promise.all([
    db.expense.findMany({ where, orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }], skip: (page - 1) * limit, take: limit, include: { category: { select: { id: true, name: true } } } }),
    db.expense.count({ where }),
    db.expense.groupBy({ by: ["currency"], where: { ...where, status: { not: "REJECTED" } }, _sum: { amount: true } }),
  ]);
  return { expenses, totals: sums.map((s) => ({ currency: s.currency, amount: s._sum.amount })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

async function validateRefs(workspaceId: string, input: { categoryId?: string | null; receiptFileId?: string | null }) {
  if (input.categoryId && !(await db.expenseCategory.findFirst({ where: { id: input.categoryId, workspaceId } }))) throw new ApiError(400, "Category not found.");
  if (input.receiptFileId && !(await db.storedFile.findFirst({ where: { id: input.receiptFileId, workspaceId } }))) throw new ApiError(400, "Receipt file not found.");
}

/** Expenses from staff need approval when the workspace requires it; managers' expenses are approved directly. */
export async function createExpense(ctx: WorkspaceContext, input: z.infer<typeof expenseInputSchema>) {
  await validateRefs(ctx.workspaceId, input);
  const approvalRequired = process.env.EXPENSE_APPROVAL_FOR_STAFF !== "false";
  const status = approvalRequired && !can(ctx.role, "expenses.approve") ? "PENDING" : "APPROVED";
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: { ...input, currency: input.currency ?? ctx.workspace.currency, workspaceId: ctx.workspaceId, createdById: ctx.userId, status, ...(status === "APPROVED" ? { reviewedById: ctx.userId, reviewedAt: new Date() } : {}) },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "EXPENSE_CREATED", type: "Expense", id: expense.id, details: { amount: expense.amount.toString(), status } }, tx);
    return expense;
  });
}

export async function updateExpense(ctx: WorkspaceContext, id: string, input: Partial<z.infer<typeof expenseInputSchema>>) {
  const expense = await db.expense.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!expense) throw new ApiError(404, "Expense not found.");
  const manager = can(ctx.role, "expenses.approve");
  if (!manager && (expense.createdById !== ctx.userId || expense.status !== "PENDING")) throw new ApiError(403, "You can only edit your own pending expenses.");
  await validateRefs(ctx.workspaceId, input);
  const updated = await db.expense.update({ where: { id }, data: input });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "EXPENSE_UPDATED", type: "Expense", id });
  return updated;
}

export async function reviewExpense(ctx: WorkspaceContext, id: string, decision: "APPROVED" | "REJECTED") {
  const expense = await db.expense.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!expense) throw new ApiError(404, "Expense not found.");
  const updated = await db.expense.update({ where: { id }, data: { status: decision, reviewedById: ctx.userId, reviewedAt: new Date() } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: `EXPENSE_${decision}`, type: "Expense", id });
  if (expense.createdById && expense.createdById !== ctx.userId) {
    const { notifyUser } = await import("./notifications");
    await notifyUser(ctx.workspaceId, expense.createdById, { type: "EXPENSE_REVIEWED", title: `Expense ${decision.toLowerCase()}`, body: `${expense.description} was ${decision.toLowerCase()}.`, link: "/dashboard/expenses" });
  }
  return updated;
}

export async function deleteExpense(ctx: WorkspaceContext, id: string) {
  const expense = await db.expense.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!expense) throw new ApiError(404, "Expense not found.");
  if (!can(ctx.role, "expenses.approve") && (expense.createdById !== ctx.userId || expense.status !== "PENDING")) throw new ApiError(403, "You can only delete your own pending expenses.");
  await db.$transaction(async (tx) => {
    await tx.expense.delete({ where: { id } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "EXPENSE_DELETED", type: "Expense", id, details: { amount: expense.amount.toString(), description: expense.description } }, tx);
  });
}
