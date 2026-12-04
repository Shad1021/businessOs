import { z } from "zod";
import { parseJson, publicRoute } from "@/lib/http/api";
import { widgetRateLimit } from "@/lib/http/widget";
import { findVisitorConversation, resolveWidget, updateVisitorContact } from "@/lib/services/support";

export const POST = publicRoute(async ({ request, params }) => {
  const settings = await resolveWidget(params.key);
  await widgetRateLimit(params.key, "contact", 10, 3600);
  const input = await parseJson(request, z.object({
    token: z.string().min(20).max(100),
    name: z.string().trim().max(120).optional().nullable(),
    email: z.string().trim().email().max(254).optional().nullable().or(z.literal("")),
    phone: z.string().trim().max(30).optional().nullable(),
  }));
  const conversation = await findVisitorConversation(settings.workspaceId, input.token);
  await updateVisitorContact(conversation, { name: input.name, email: input.email || null, phone: input.phone });
  return { saved: true };
});
