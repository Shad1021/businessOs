import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { logActivity } from "@/lib/services/activity";
import { getLeadOrThrow } from "@/lib/services/leads";

export const POST = workspaceRoute("leads.write", async ({ request, ctx, params }) => {
  const lead = await getLeadOrThrow(ctx.workspaceId, params.id);
  const { body, type } = await parseJson(request, z.object({ body: z.string().trim().min(1).max(5000), type: z.enum(["NOTE", "CALL", "MEETING", "EMAIL", "WHATSAPP"]).default("NOTE") }));
  return logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, leadId: lead.id, type, body });
}, { status: 201 });
