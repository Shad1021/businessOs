import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { workspaceRoute } from "@/lib/http/api";
import { retryRun } from "@/lib/automation/engine";

export const POST = workspaceRoute("automations.manage", async ({ ctx, params }) => {
  const run = await db.automationRun.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!run) throw new ApiError(404, "Run not found.");
  if (run.status !== "FAILED") throw new ApiError(400, "Only failed runs can be retried.");
  await retryRun(run.id);
  return db.automationRun.findUnique({ where: { id: run.id } });
});
