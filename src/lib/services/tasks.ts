import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { notifyUser } from "./notifications";

export const taskInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).optional().nullable().transform((v) => v || null),
  dueAt: z.coerce.date().optional().nullable(),
  assigneeId: z.string().max(40).optional().nullable(),
  customerId: z.string().max(40).optional().nullable(),
  leadId: z.string().max(40).optional().nullable(),
  documentId: z.string().max(40).optional().nullable(),
});

type Ctx = { workspaceId: string; userId: string | null };

async function validate(workspaceId: string, input: Partial<z.infer<typeof taskInputSchema>>) {
  const checks: Promise<unknown>[] = [];
  if (input.assigneeId) checks.push(db.workspaceMember.findFirst({ where: { workspaceId, userId: input.assigneeId } }).then((r) => { if (!r) throw new ApiError(400, "Assignee is not a workspace member."); }));
  if (input.customerId) checks.push(db.customer.findFirst({ where: { workspaceId, id: input.customerId } }).then((r) => { if (!r) throw new ApiError(400, "Customer not found."); }));
  if (input.leadId) checks.push(db.lead.findFirst({ where: { workspaceId, id: input.leadId } }).then((r) => { if (!r) throw new ApiError(400, "Lead not found."); }));
  if (input.documentId) checks.push(db.businessDocument.findFirst({ where: { workspaceId, id: input.documentId } }).then((r) => { if (!r) throw new ApiError(400, "Document not found."); }));
  await Promise.all(checks);
}

export async function createTask(ctx: Ctx, input: z.infer<typeof taskInputSchema>, source = "MANUAL") {
  await validate(ctx.workspaceId, input);
  const task = await db.task.create({ data: { ...input, workspaceId: ctx.workspaceId, createdById: ctx.userId, source } });
  if (task.assigneeId && task.assigneeId !== ctx.userId) {
    await notifyUser(ctx.workspaceId, task.assigneeId, { type: "TASK_ASSIGNED", title: `New task: ${task.title}`, body: task.description ?? undefined, link: "/dashboard/tasks" });
  }
  return task;
}

export async function updateTask(ctx: Ctx, id: string, input: Partial<z.infer<typeof taskInputSchema>> & { status?: "OPEN" | "DONE" | "CANCELLED" }) {
  const task = await db.task.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!task) throw new ApiError(404, "Task not found.");
  await validate(ctx.workspaceId, input);
  const data: Prisma.TaskUncheckedUpdateInput = { ...input };
  if (input.status) data.completedAt = input.status === "DONE" ? new Date() : null;
  return db.task.update({ where: { id }, data });
}
