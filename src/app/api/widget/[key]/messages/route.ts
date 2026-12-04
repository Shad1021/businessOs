import { z } from "zod";
import { parseJson, publicRoute } from "@/lib/http/api";
import { ApiError } from "@/lib/http/errors";
import { widgetRateLimit } from "@/lib/http/widget";
import { findVisitorConversation, receiveCustomerMessage, resolveWidget, visitorMessages } from "@/lib/services/support";

/** Polling endpoint. The visitor token is sent in a header so it never appears in URLs or logs. */
export const GET = publicRoute(async ({ request, params }) => {
  const settings = await resolveWidget(params.key);
  const conversation = await findVisitorConversation(settings.workspaceId, request.headers.get("x-visitor-token") ?? "");
  const after = request.nextUrl.searchParams.get("after");
  const messages = await visitorMessages(conversation.id, after ? new Date(after) : undefined);
  return { status: conversation.status, messages };
});

export const POST = publicRoute(async ({ request, params }) => {
  const settings = await resolveWidget(params.key);
  await widgetRateLimit(params.key, "msg", 30, 300);
  const { token, body } = await parseJson(request, z.object({ token: z.string().min(20).max(100), body: z.string().trim().min(1).max(4000) }));
  const conversation = await findVisitorConversation(settings.workspaceId, token);
  if (conversation.status === "ARCHIVED") throw new ApiError(410, "This conversation has ended. Please start a new one.");
  const message = await receiveCustomerMessage(conversation, body);
  return { id: message.id, createdAt: message.createdAt };
});
