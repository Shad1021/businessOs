import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { createStage, getStages, reorderStages, stageInputSchema } from "@/lib/services/leads";

export const GET = workspaceRoute("workspace.view", async ({ ctx }) => getStages(ctx.workspaceId));
export const POST = workspaceRoute("pipeline.manage", async ({ request, ctx }) => createStage(ctx, await parseJson(request, stageInputSchema)), { status: 201 });
/** PUT { ids: string[] } reorders all stages. */
export const PUT = workspaceRoute("pipeline.manage", async ({ request, ctx }) => {
  const { ids } = await parseJson(request, z.object({ ids: z.array(z.string().max(40)).min(1).max(20) }));
  await reorderStages(ctx, ids);
  return getStages(ctx.workspaceId);
});
