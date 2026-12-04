import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { agentReply } from "@/lib/services/support";

/** POST { body, internal? } — internal notes are never shown to the customer. */
export const POST = workspaceRoute("support.reply", async ({ request, ctx, params }) => {
  const { body, internal } = await parseJson(request, z.object({ body: z.string().trim().min(1).max(4000), internal: z.boolean().optional() }));
  return agentReply(ctx, params.id, body, Boolean(internal));
}, { status: 201 });
