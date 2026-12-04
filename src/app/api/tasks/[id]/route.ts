import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { taskInputSchema, updateTask } from "@/lib/services/tasks";

export const PATCH = workspaceRoute("tasks.write", async ({ request, ctx, params }) =>
  updateTask(ctx, params.id, await parseJson(request, taskInputSchema.partial().extend({ status: z.enum(["OPEN", "DONE", "CANCELLED"]).optional() }))),
);
export const DELETE = workspaceRoute("tasks.write", async ({ ctx, params }) => {
  const r = await db.task.deleteMany({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!r.count) throw new ApiError(404, "Task not found.");
  return { deleted: true };
});
