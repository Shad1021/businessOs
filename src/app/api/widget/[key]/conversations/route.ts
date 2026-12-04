import { z } from "zod";
import { parseJson, publicRoute } from "@/lib/http/api";
import { widgetRateLimit } from "@/lib/http/widget";
import { resolveWidget, startWebsiteConversation } from "@/lib/services/support";

const schema = z.object({
  name: z.string().trim().max(120).optional().nullable(),
  email: z.string().trim().email().max(254).optional().nullable().or(z.literal("")),
  phone: z.string().trim().max(30).optional().nullable(),
  message: z.string().trim().min(1).max(4000),
});

export const POST = publicRoute(async ({ request, params }) => {
  const settings = await resolveWidget(params.key);
  await widgetRateLimit(params.key, "start", 5, 3600);
  const input = await parseJson(request, schema);
  const { conversation, token } = await startWebsiteConversation(settings.workspaceId, { ...input, email: input.email || null });
  return { conversationId: conversation.id, token };
});
