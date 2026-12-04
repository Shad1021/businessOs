import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { deleteStage, stageInputSchema, updateStage } from "@/lib/services/leads";

export const PATCH = workspaceRoute("pipeline.manage", async ({ request, ctx, params }) => updateStage(ctx, params.id, await parseJson(request, stageInputSchema.partial())));
/** DELETE ?moveTo=<stageId> moves the stage's leads before removing it. */
export const DELETE = workspaceRoute("pipeline.manage", async ({ request, ctx, params }) => {
  const moveTo = z.string().min(1).max(40).parse(request.nextUrl.searchParams.get("moveTo"));
  await deleteStage(ctx, params.id, moveTo);
  return { deleted: true };
});
