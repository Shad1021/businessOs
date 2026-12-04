import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { assertWithinLimit } from "@/lib/billing/entitlements";
import { aiConfigured, AIProviderError, getAIProvider, type AIChatRequest, type AIChatResponse, type AIProvider } from "./provider";

/** Checks plan limits, calls the provider and records token usage for the workspace. */
export async function aiChat(ctx: { workspaceId: string; userId?: string | null }, feature: string, request: AIChatRequest, provider?: AIProvider): Promise<AIChatResponse> {
  if (!aiConfigured()) throw new ApiError(503, "AI is not configured for this installation. An administrator must set the AI provider credentials.");
  await assertWithinLimit(ctx.workspaceId, "aiRequests");
  const p = provider ?? getAIProvider();
  try {
    const res = await p.chat(request);
    await db.aiUsage.create({ data: { workspaceId: ctx.workspaceId, userId: ctx.userId ?? null, feature, provider: p.name, model: p.model, inputTokens: res.usage.inputTokens, outputTokens: res.usage.outputTokens } });
    return res;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) throw new ApiError(504, "The AI service took too long to respond.");
    // Provider HTTP errors, DNS/connection failures (fetch TypeError) and malformed responses.
    console.error(`AI ${feature} failed:`, error instanceof AIProviderError ? error.message : error);
    throw new ApiError(502, "The AI service is temporarily unavailable. Please try again shortly.");
  }
}

/** Extracts the first JSON object from a model reply (models sometimes wrap JSON in prose or fences). */
export function parseJsonReply<T>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return null;
  }
}
