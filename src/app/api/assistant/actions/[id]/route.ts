import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { resolvePendingAction } from "@/lib/ai/assistant";

/** POST { decision: "confirm" | "reject" } */
export const POST = workspaceRoute("ai.use", async ({ request, ctx, params }) => {
  const { decision } = await parseJson(request, z.object({ decision: z.enum(["confirm", "reject"]) }));
  return resolvePendingAction(ctx, params.id, decision);
});
