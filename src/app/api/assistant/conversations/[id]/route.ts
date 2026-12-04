import { db } from "@/lib/db/prisma";
import { workspaceRoute } from "@/lib/http/api";
import { conversationView, getConversation } from "@/lib/ai/assistant";

export const GET = workspaceRoute("ai.use", async ({ ctx, params }) => conversationView(ctx, params.id));
export const DELETE = workspaceRoute("ai.use", async ({ ctx, params }) => {
  await getConversation(ctx, params.id);
  await db.aiConversation.delete({ where: { id: params.id } });
  return { deleted: true };
});
