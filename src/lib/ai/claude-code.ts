import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import type { AIChatRequest, AIChatResponse, AIContent, AIMessage, AIProvider, AIResponse } from "./provider";

/**
 * LOCAL DEVELOPMENT provider: runs Claude through the Claude Code CLI (`claude -p`) using the
 * developer's logged-in Claude Code session, so no API key is needed.
 *
 * - Built-in tools, MCP servers and settings are disabled; the CLI runs in a temp directory.
 * - Business OS tools are offered through a JSON protocol in the prompt; tool calls are parsed and then
 *   validated/permission-checked/confirmation-gated exactly like native tool calls.
 * - No image/PDF input (OCR of scans is unavailable with this provider).
 * - Not for production customer traffic: use AI_PROVIDER=anthropic with an API key there.
 */
export class ClaudeCodeProvider implements AIProvider {
  name = "claude-code";
  supportsPdfInput = false;
  supportsImages = false;
  constructor(public model: string, private binary = "claude", private timeoutMs = 180_000) {}

  private run(system: string, prompt: string): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
    const args = ["-p", "--output-format", "json", "--tools", "", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--system-prompt", system];
    if (this.model) args.push("--model", this.model);
    return new Promise((resolve, reject) => {
      const child = spawn(this.binary, args, { cwd: tmpdir(), env: process.env, stdio: ["pipe", "pipe", "pipe"] });
      let out = "", err = "";
      const timer = setTimeout(() => { child.kill("SIGTERM"); reject(Object.assign(new Error("Claude Code CLI timed out."), { name: "TimeoutError" })); }, this.timeoutMs);
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("error", (e) => { clearTimeout(timer); reject(new Error(`Could not start the Claude Code CLI (${this.binary}): ${e.message}. Set CLAUDE_CODE_PATH.`)); });
      child.on("close", (code) => {
        clearTimeout(timer);
        let json: { result?: string; is_error?: boolean; usage?: { input_tokens?: number; output_tokens?: number } } | null = null;
        try { json = JSON.parse(out); } catch { /* handled below */ }
        if (code !== 0 || !json || json.is_error || typeof json.result !== "string") {
          return reject(new Error(`Claude Code CLI failed (exit ${code}): ${(json?.result ?? err ?? out).toString().slice(0, 300)}`));
        }
        resolve({ text: json.result, inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 });
      });
      child.stdin.end(prompt);
    });
  }

  async chat(req: AIChatRequest): Promise<AIChatResponse> {
    const toolNames = new Set((req.tools ?? []).map((t) => t.name));
    const toolSpec = req.tools?.length
      ? [
          "",
          "## Tools",
          "You can call these tools to read or propose changes to the user's business records:",
          ...req.tools.map((t) => `- ${t.name}: ${t.description}\n  input JSON schema: ${JSON.stringify(t.inputSchema)}`),
          "",
          'To call tools, reply with ONLY a JSON object and nothing else: {"tool_calls":[{"name":"<tool>","input":{...}}]}',
          "You will then receive the results and can answer, or call more tools. When you are ready to answer the user, reply in plain prose (not JSON).",
          "Never invent data that a tool could provide — call the tool.",
        ].join("\n")
      : "";
    const render = (c: AIContent) => {
      switch (c.type) {
        case "text": return c.text;
        case "tool_use": return `[Called tool ${c.name} with ${JSON.stringify(c.input)}]`;
        case "tool_result": return `[Tool result${c.isError ? " (error)" : ""}]\n${c.content}`;
        case "image": case "document": return "[Attachment omitted: not supported by the local Claude Code provider]";
        default: return "";
      }
    };
    const transcript = req.messages.map((m) => {
      const body = typeof m.content === "string" ? m.content : m.content.map(render).filter(Boolean).join("\n");
      return `### ${m.role === "user" ? "User" : "Assistant"}\n${body}`;
    }).join("\n\n");
    const last = req.messages[req.messages.length - 1];
    const prompt = req.messages.length === 1 && typeof last.content === "string" ? last.content : `${transcript}\n\n### Assistant (your next reply)`;
    const { text, inputTokens, outputTokens } = await this.run(`${req.system ?? "You are a helpful assistant."}${toolSpec}`, prompt);

    if (toolNames.size) {
      const match = text.trim().match(/^```(?:json)?\s*([\s\S]*?)```$|^(\{[\s\S]*\})$/);
      const candidate = match?.[1] ?? match?.[2];
      if (candidate) {
        try {
          const parsed = JSON.parse(candidate) as { tool_calls?: { name?: string; input?: Record<string, unknown> }[] };
          const calls = (parsed.tool_calls ?? []).filter((c) => typeof c.name === "string" && toolNames.has(c.name));
          if (calls.length) {
            return {
              content: calls.map((c) => ({ type: "tool_use" as const, id: `cc_${randomUUID()}`, name: c.name!, input: c.input && typeof c.input === "object" ? c.input : {} })),
              stopReason: "tool_use",
              usage: { inputTokens, outputTokens },
            };
          }
        } catch { /* plain text reply */ }
      }
    }
    return { content: [{ type: "text", text }], stopReason: "end", usage: { inputTokens, outputTokens } };
  }

  async generate(messages: AIMessage[]): Promise<AIResponse> {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const res = await this.chat({ system: system || undefined, messages: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role as "user" | "assistant", content: m.content })) });
    return { text: res.content.map((c) => (c.type === "text" ? c.text : "")).join(""), usage: res.usage };
  }
}
