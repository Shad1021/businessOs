import Anthropic from "@anthropic-ai/sdk";
import { ClaudeCodeProvider } from "./claude-code";

/**
 * Provider-independent AI layer. Configure with AI_PROVIDER ("anthropic" | "openai-compatible"),
 * AI_API_KEY, AI_MODEL and (for openai-compatible) AI_BASE_URL. Credentials never leave the server.
 */
export type AIMessage = { role: "system" | "user" | "assistant"; content: string };
export type AIResponse = { text: string; usage?: { inputTokens?: number; outputTokens?: number } };

export type AIContent =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; toolUseId: string; content: string; isError?: boolean }
  | { type: "image"; mediaType: string; data: string }
  | { type: "document"; mediaType: "application/pdf"; data: string }
  /** Provider-specific block (e.g. Claude thinking) kept verbatim so it can be replayed unchanged. */
  | { type: "provider_raw"; provider: string; block: Record<string, unknown> };

export type AIChatMessage = { role: "user" | "assistant"; content: string | AIContent[] };
export type AITool = { name: string; description: string; inputSchema: Record<string, unknown> };
export type AIChatRequest = { system?: string; messages: AIChatMessage[]; tools?: AITool[]; maxTokens?: number; temperature?: number };
export type AIChatResponse = { content: AIContent[]; stopReason: "end" | "tool_use" | "max_tokens" | "refusal" | "other"; usage: { inputTokens: number; outputTokens: number } };

export interface AIProvider {
  name: string;
  model: string;
  supportsPdfInput: boolean;
  supportsImages: boolean;
  chat(request: AIChatRequest): Promise<AIChatResponse>;
  generate(messages: AIMessage[], options?: { temperature?: number; maxTokens?: number }): Promise<AIResponse>;
}

export class AIProviderError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

const TIMEOUT_MS = 90_000;

function textOf(content: AIContent[]) {
  return content.filter((c): c is { type: "text"; text: string } => c.type === "text").map((c) => c.text).join("\n").trim();
}

abstract class BaseProvider implements AIProvider {
  abstract name: string;
  abstract supportsPdfInput: boolean;
  abstract supportsImages: boolean;
  constructor(public model: string, protected apiKey: string) {}
  abstract chat(request: AIChatRequest): Promise<AIChatResponse>;
  async generate(messages: AIMessage[], options: { temperature?: number; maxTokens?: number } = {}): Promise<AIResponse> {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const res = await this.chat({
      system: system || undefined,
      messages: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      temperature: options.temperature,
      maxTokens: options.maxTokens,
    });
    return { text: textOf(res.content), usage: res.usage };
  }
}

/**
 * Claude via the official Anthropic SDK (Messages API).
 * - Current Claude models always think and reject sampling params, so `temperature` is never sent.
 * - Every non-text/tool block (thinking, fallback, …) is kept verbatim as `provider_raw` and replayed
 *   unchanged on the next request, which the API requires within tool loops.
 * - Server-side refusal fallbacks are enabled (`fallbacks: "default"`) so a declined request is retried
 *   on a suitable model within the same call.
 */
class AnthropicProvider extends BaseProvider {
  name = "anthropic";
  supportsPdfInput = true;
  supportsImages = true;
  private client: Anthropic;
  constructor(model: string, apiKey: string, baseURL?: string) {
    super(model, apiKey);
    this.client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}), timeout: TIMEOUT_MS, maxRetries: 2 });
  }
  async chat(req: AIChatRequest): Promise<AIChatResponse> {
    const toBlock = (c: AIContent): Anthropic.Beta.BetaContentBlockParam => {
      switch (c.type) {
        case "text": return { type: "text", text: c.text };
        case "tool_use": return { type: "tool_use", id: c.id, name: c.name, input: c.input };
        case "tool_result": return { type: "tool_result", tool_use_id: c.toolUseId, content: c.content, ...(c.isError ? { is_error: true } : {}) };
        case "image": return { type: "image", source: { type: "base64", media_type: c.mediaType as "image/png", data: c.data } };
        case "document": return { type: "document", source: { type: "base64", media_type: c.mediaType, data: c.data } };
        case "provider_raw": return c.block as unknown as Anthropic.Beta.BetaContentBlockParam;
      }
    };
    const messages: Anthropic.Beta.BetaMessageParam[] = req.messages.map((m) => ({
      role: m.role,
      content: typeof m.content === "string" ? m.content : m.content.filter((c) => c.type !== "provider_raw" || c.provider === "anthropic").map(toBlock),
    }));
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create({
        model: this.model,
        // Thinking shares the output budget; a low cap would truncate replies mid-thought. Reply length is set in prompts.
        max_tokens: Math.max(req.maxTokens ?? 0, 16000),
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        ...(req.system ? { system: req.system } : {}),
        messages,
        ...(req.tools?.length ? { tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema })) } : {}),
      });
    } catch (error) {
      if (error instanceof Anthropic.APIError) throw new AIProviderError(`AI provider error (${error.status ?? "network"}): ${error.message}`, error.status);
      throw error;
    }
    const content: AIContent[] = response.content.map((b): AIContent =>
      b.type === "text" ? { type: "text", text: b.text }
        : b.type === "tool_use" ? { type: "tool_use", id: b.id, name: b.name, input: (b.input ?? {}) as Record<string, unknown> }
        : { type: "provider_raw", provider: "anthropic", block: b as unknown as Record<string, unknown> },
    );
    const stop = response.stop_reason;
    return {
      content,
      stopReason: stop === "tool_use" ? "tool_use" : stop === "max_tokens" ? "max_tokens" : stop === "end_turn" ? "end" : stop === "refusal" ? "refusal" : "other",
      usage: { inputTokens: response.usage.input_tokens ?? 0, outputTokens: response.usage.output_tokens ?? 0 },
    };
  }
}

type OAIMessage =
  | { role: "system" | "user"; content: string | { type: string; text?: string; image_url?: { url: string } }[] }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

class OpenAICompatibleProvider extends BaseProvider {
  name = "openai-compatible";
  supportsPdfInput = false;
  supportsImages = true;
  constructor(model: string, apiKey: string, private baseUrl: string) {
    super(model, apiKey);
  }
  async chat(req: AIChatRequest): Promise<AIChatResponse> {
    const messages: OAIMessage[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    for (const m of req.messages) {
      if (typeof m.content === "string") {
        messages.push(m.role === "user" ? { role: "user", content: m.content } : { role: "assistant", content: m.content });
        continue;
      }
      if (m.role === "assistant") {
        const calls = m.content.filter((c): c is Extract<AIContent, { type: "tool_use" }> => c.type === "tool_use");
        messages.push({ role: "assistant", content: textOf(m.content) || null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.input) } })) } : {}) });
      } else {
        for (const c of m.content) if (c.type === "tool_result") messages.push({ role: "tool", tool_call_id: c.toolUseId, content: c.content });
        type Part = { type: string; text?: string; image_url?: { url: string } };
        const parts = m.content.flatMap((c): Part[] =>
          c.type === "text" ? [{ type: "text", text: c.text }] : c.type === "image" ? [{ type: "image_url", image_url: { url: `data:${c.mediaType};base64,${c.data}` } }] : [],
        );
        if (parts.length) messages.push({ role: "user", content: parts });
      }
    }
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        max_tokens: req.maxTokens ?? 2048,
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        messages,
        ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } })) } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as {
      choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      error?: { message?: string };
    };
    if (!res.ok) throw new AIProviderError(`AI provider error (${res.status}): ${json.error?.message ?? "request failed"}`, res.status);
    const choice = json.choices?.[0];
    const content: AIContent[] = [];
    if (choice?.message?.content) content.push({ type: "text", text: choice.message.content });
    for (const call of choice?.message?.tool_calls ?? []) {
      let input: Record<string, unknown> = {};
      try { input = JSON.parse(call.function.arguments || "{}"); } catch { input = {}; }
      content.push({ type: "tool_use", id: call.id, name: call.function.name, input });
    }
    return {
      content,
      stopReason: choice?.finish_reason === "tool_calls" ? "tool_use" : choice?.finish_reason === "length" ? "max_tokens" : "end",
      usage: { inputTokens: json.usage?.prompt_tokens ?? 0, outputTokens: json.usage?.completion_tokens ?? 0 },
    };
  }
}

export function aiConfigured(): boolean {
  const p = process.env.AI_PROVIDER;
  if (p === "claude-code") return true;
  if (!process.env.AI_API_KEY) return false;
  if (p === "anthropic") return true;
  if (p === "openai-compatible") return Boolean(process.env.AI_BASE_URL && process.env.AI_MODEL);
  return false;
}

let warnedClaudeCode = false;

export function getAIProvider(): AIProvider {
  if (process.env.AI_PROVIDER === "claude-code") {
    if (!warnedClaudeCode && process.env.NODE_ENV === "production") {
      warnedClaudeCode = true;
      console.warn("AI_PROVIDER=claude-code uses a personal Claude Code login and is meant for local development only. Use AI_PROVIDER=anthropic with an API key for real customer traffic.");
    }
    return new ClaudeCodeProvider(process.env.AI_MODEL || "", process.env.CLAUDE_CODE_PATH || "claude");
  }
  const key = process.env.AI_API_KEY;
  if (!aiConfigured() || !key) throw new AIProviderError("AI provider not configured. Set AI_PROVIDER, AI_API_KEY and AI_MODEL.");
  if (process.env.AI_PROVIDER === "anthropic") return new AnthropicProvider(process.env.AI_MODEL || "claude-opus-5-5", key, process.env.AI_BASE_URL || undefined);
  return new OpenAICompatibleProvider(process.env.AI_MODEL!, key, process.env.AI_BASE_URL!);
}

export { textOf };
