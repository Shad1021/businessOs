/**
 * AI integration test. Starts a local stand-in for an OpenAI-compatible endpoint (test harness only)
 * and exercises the real application code paths: provider adapter, tool calling, confirmation gate,
 * usage tracking, support AI replies + escalation, document Q&A citations.
 *
 * Run the app with: AI_PROVIDER=openai-compatible AI_BASE_URL=http://localhost:3200/v1 AI_MODEL=stub AI_API_KEY=test
 * Then: DATABASE_URL=<test db> TEST_BASE_URL=http://localhost:3100 npx tsx tests/ai-integration.ts
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
if (!/_test\b|_test\?/.test(process.env.DATABASE_URL ?? "")) throw new Error("Refusing to run: DATABASE_URL must point at a *_test database.");
const db = new PrismaClient();
const calls: { system: string; last: string }[] = [];

type Msg = { role: string; content: unknown; tool_calls?: unknown[] };
const text = (c: unknown) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p: { text?: string }) => p.text ?? "").join(" ") : "");

const stub = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw) as { messages: Msg[]; tools?: unknown[] };
  const system = text(body.messages.find((m) => m.role === "system")?.content);
  const last = body.messages[body.messages.length - 1];
  calls.push({ system: system.slice(0, 60), last: text(last.content).slice(0, 80) });
  const reply = (message: Record<string, unknown>, finish = "stop") => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ finish_reason: finish, message }], usage: { prompt_tokens: 120, completion_tokens: 30 } }));
  };
  if (req.headers.authorization !== "Bearer test") { res.statusCode = 401; return res.end(JSON.stringify({ error: { message: "bad key" } })); }
  if (system.includes("customer support assistant")) {
    const q = text(body.messages[body.messages.length - 1].content);
    return reply({ content: q.includes("refund") ? JSON.stringify({ reply: "Let me get a colleague to help with that.", needs_human: true, reason: "Refund request" }) : JSON.stringify({ reply: "We are open Mon–Sat 8am–6pm.", needs_human: false, reason: "From hours entry" }) });
  }
  if (system.includes("You analyse business documents")) return reply({ content: JSON.stringify({ classification: "contract", summary: "A supply contract with a payment deadline.", parties: ["Nile Hardware Ltd"], dates: [{ label: "Payment deadline", date: "30 June 2026" }], amounts: [], fields: {} }) });
  if (system.includes("numbered excerpts")) return reply({ content: "The payment deadline is 30 June 2026 [1]." });
  if (body.tools?.length) {
    if (last.role === "tool") return reply({ content: `Here is what I found: ${text(last.content).slice(0, 60)}` });
    const q = text(last.content).toLowerCase();
    if (q.includes("overdue")) return reply({ content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "list_invoices", arguments: JSON.stringify({ status: "OVERDUE" }) } }] }, "tool_calls");
    if (q.includes("create a customer")) return reply({ content: null, tool_calls: [{ id: "call_2", type: "function", function: { name: "create_customer", arguments: JSON.stringify({ name: "Kato Supplies", phone: "+256700111222" }) } }] }, "tool_calls");
    if (q.includes("forbidden")) return reply({ content: null, tool_calls: [{ id: "call_3", type: "function", function: { name: "financial_summary", arguments: "{}" } }] }, "tool_calls");
  }
  return reply({ content: "OK." });
});

class Client {
  cookie = "";
  async req(path: string, init: { method?: string; body?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
    const res = await fetch(BASE + path, { method: init.method ?? (init.body !== undefined || init.form ? "POST" : "GET"), headers: { ...(init.form ? {} : { "Content-Type": "application/json" }), Origin: BASE, ...(this.cookie ? { Cookie: this.cookie } : {}), ...init.headers }, body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined) });
    const m = res.headers.get("set-cookie")?.match(/businessos_session=([^;]*)/);
    if (m) this.cookie = `businessos_session=${m[1]}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic assertions
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
  }
}

async function until<T>(fn: () => Promise<T | null | undefined | false>, label: string) {
  for (let i = 0; i < 40; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 400)); }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  await new Promise<void>((r) => stub.listen(3200, r));
  // Test database only (guarded above): reset rate-limit counters left by previous runs from localhost.
  await db.rateLimitHit.deleteMany({});
  await db.loginAttempt.deleteMany({});
  const run = Date.now().toString(36);
  const A = new Client();
  await A.req("/api/auth/register", { body: { name: "AI Owner", email: `ai-${run}@example.test`, password: "ai-owner-pass-1" } });
  await A.req("/api/workspace", { body: { name: `AI Biz ${run}` } });
  let n = 0;
  const ok = (name: string) => { n++; console.log(`  ✓ ${name}`); };

  // 1. Read tool via provider tool-calling
  const t1 = await A.req("/api/assistant/conversations", { body: { message: "Which invoices are overdue?" } });
  assert.equal(t1.status, 200, JSON.stringify(t1.body));
  const view = await A.req(`/api/assistant/conversations/${t1.body.data.conversationId}`);
  assert.ok(view.body.data.items.some((i: { kind: string; text: string }) => i.kind === "tools" && i.text.includes("list_invoices")));
  assert.ok(view.body.data.items.some((i: { kind: string; text: string }) => i.kind === "assistant" && i.text.includes("Here is what I found")));
  const ws = (await db.workspaceMember.findFirst({ where: { user: { email: `ai-${run}@example.test` } } }))!.workspaceId;
  assert.ok((await db.aiUsage.count({ where: { workspaceId: ws, feature: "assistant" } })) >= 2, "token usage recorded per call");
  ok("assistant answers with a read tool; usage tracked");

  // 2. Write tool → pending action, nothing created until confirmed
  const t2 = await A.req("/api/assistant/conversations", { body: { message: "Please create a customer Kato Supplies", conversationId: t1.body.data.conversationId } });
  const actionId = t2.body.data.proposedActionIds[0];
  assert.ok(actionId);
  assert.equal(await db.customer.count({ where: { workspaceId: ws, name: "Kato Supplies" } }), 0, "nothing is created before confirmation");
  const B = new Client();
  await B.req("/api/auth/register", { body: { name: "Other", email: `ai-other-${run}@example.test`, password: "other-pass-123" } });
  await B.req("/api/workspace", { body: { name: `Other Biz ${run}` } });
  assert.equal((await B.req(`/api/assistant/actions/${actionId}`, { body: { decision: "confirm" } })).status, 404, "another tenant cannot confirm");
  const conf = await A.req(`/api/assistant/actions/${actionId}`, { body: { decision: "confirm" } });
  assert.equal(conf.body.data.status, "EXECUTED");
  assert.equal(await db.customer.count({ where: { workspaceId: ws, name: "Kato Supplies" } }), 1);
  assert.equal((await A.req(`/api/assistant/actions/${actionId}`, { body: { decision: "confirm" } })).status, 409, "actions execute once");
  ok("write tools require confirmation, execute once, tenant-scoped");

  // 3. Support AI reply + escalation
  const s = await A.req("/api/support/settings", { method: "PATCH", body: { widgetEnabled: true, aiEnabled: true } });
  await A.req("/api/support/knowledge", { body: { kind: "HOURS", title: "Opening hours", content: "Mon–Sat 8am–6pm" } });
  const key = s.body.data.widgetKey;
  const v = new Client();
  const start = await v.req(`/api/widget/${key}/conversations`, { body: { name: "Vic", message: "When are you open?" } });
  const token = start.body.data.token;
  const msgs = await until(async () => { const r = await v.req(`/api/widget/${key}/messages`, { headers: { "x-visitor-token": token } }); return r.body.data.messages.find((m: { sender: string }) => m.sender === "AI") ? r.body.data.messages : null; }, "AI reply");
  assert.ok(msgs.some((m: { sender: string; body: string }) => m.sender === "AI" && m.body.includes("Mon–Sat")));
  await v.req(`/api/widget/${key}/messages`, { body: { token, body: "I want a refund" } });
  const conv = await until(() => db.conversation.findFirst({ where: { id: start.body.data.conversationId, escalated: true } }), "escalation");
  assert.equal(conv.aiEnabled, false);
  assert.ok(await db.notification.findFirst({ where: { workspaceId: ws, type: "SUPPORT_ESCALATED" } }));
  ok("support AI replies from knowledge base and escalates to a human");

  // 4. Document analysis + cited answer
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText("Supply contract. Payment deadline: 30 June 2026.", { x: 40, y: 700, size: 11, font: f });
  const fd = new FormData();
  fd.set("file", new Blob([Buffer.from(await pdf.save())], { type: "application/pdf" }), "contract.pdf");
  const up = await A.req("/api/files", { form: fd });
  const file = await until(() => db.storedFile.findFirst({ where: { id: up.body.data.id, extractionStatus: "COMPLETED" } }), "extraction");
  assert.equal(file.classification, "contract");
  const ask = await A.req("/api/documents/ask", { body: { question: "What is the payment deadline?", fileIds: [file.id] } });
  assert.match(ask.body.data.answer, /30 June 2026 \[1\]/);
  assert.equal(ask.body.data.sources[0].fileName, "contract.pdf");
  assert.equal(ask.body.data.sources[0].page, 1);
  assert.equal((await B.req("/api/documents/ask", { body: { question: "deadline?", fileIds: [file.id] } })).status, 404);
  ok("document classification, summary and cited Q&A");

  console.log(`\n${n} AI checks passed (${calls.length} provider calls).`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { stub.close(); await db.$disconnect(); });
