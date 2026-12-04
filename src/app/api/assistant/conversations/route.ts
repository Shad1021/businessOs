import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { runAssistantTurn } from "@/lib/ai/assistant";

export const GET = workspaceRoute("ai.use", async ({ ctx }) =>
  db.aiConversation.findMany({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId }, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, title: true, updatedAt: true } }),
);

/** POST { message, conversationId? } runs one assistant turn. */
export const POST = workspaceRoute("ai.use", async ({ request, ctx }) => {
  await rateLimit(`assistant:${ctx.userId}`, 40, 600);
  const { message, conversationId } = await parseJson(request, z.object({ message: z.string().trim().min(1).max(4000), conversationId: z.string().max(40).optional() }));
  return runAssistantTurn(ctx, conversationId ?? null, message);
});
