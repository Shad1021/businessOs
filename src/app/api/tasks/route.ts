import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { createTask, taskInputSchema } from "@/lib/services/tasks";

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const q = parseQuery(request, z.object({ status: z.enum(["OPEN", "DONE", "CANCELLED"]).optional().default("OPEN"), mine: z.string().optional() }));
  return db.task.findMany({
    where: { workspaceId: ctx.workspaceId, status: q.status, ...(q.mine === "1" ? { assigneeId: ctx.userId } : {}) },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
    include: { customer: { select: { id: true, name: true } }, lead: { select: { id: true, name: true } } },
  });
});
export const POST = workspaceRoute("tasks.write", async ({ request, ctx }) => createTask(ctx, await parseJson(request, taskInputSchema)), { status: 201 });
