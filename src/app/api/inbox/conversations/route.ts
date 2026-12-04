import { z } from "zod";
import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { inboxList } from "@/lib/services/support";

export const GET = workspaceRoute("support.reply", async ({ request, ctx }) => {
  const q = parseQuery(request, z.object({ status: z.string().optional(), channel: z.string().optional(), mine: z.string().optional(), escalated: z.string().optional() }));
  return inboxList(ctx.workspaceId, { status: q.status, channel: q.channel, assignedToId: q.mine === "1" ? ctx.userId : undefined, escalated: q.escalated === "1" });
});
