/**
 * Live smoke test of AI features through the local Claude Code session (AI_PROVIDER=claude-code).
 * Start the app on the TEST database with AI_PROVIDER=claude-code, then:
 *   DATABASE_URL=<test db> TEST_BASE_URL=http://localhost:3100 npx tsx tests/claude-code-smoke.ts
 * Uses real model calls, so assertions check behaviour, not exact wording.
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
if (!/_test\b|_test\?/.test(process.env.DATABASE_URL ?? "")) throw new Error("Refusing to run: DATABASE_URL must point at a *_test database.");
const db = new PrismaClient();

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
const until = async <T>(fn: () => Promise<T | null | undefined | false>, label: string, tries = 90) => {
  for (let i = 0; i < tries; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error(`Timed out waiting for ${label}`);
};

async function main() {
  await db.rateLimitHit.deleteMany({});
  const run = Date.now().toString(36);
  const A = new Client();
  await A.req("/api/auth/register", { body: { name: "Smoke Owner", email: `cc-${run}@example.test`, password: "smoke-pass-123" } });
  await A.req("/api/workspace", { body: { name: `Kampala Tech ${run}` } });
  await A.req("/api/crm/customers", { body: { name: "Nakato Grace", company: "Grace Salon", email: "grace@example.test" } });
  const ws = (await db.workspaceMember.findFirst({ where: { user: { email: `cc-${run}@example.test` } } }))!.workspaceId;

  let t = Date.now();
  const q = await A.req("/api/assistant/conversations", { body: { message: "How many customers do we have, and who are they?" } });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  const v1 = await A.req(`/api/assistant/conversations/${q.body.data.conversationId}`);
  const tools = v1.body.data.items.filter((i: { kind: string }) => i.kind === "tools").map((i: { text: string }) => i.text).join(",");
  const answer = v1.body.data.items.filter((i: { kind: string }) => i.kind === "assistant").map((i: { text: string }) => i.text).join("\n");
  console.log(`  assistant (${((Date.now() - t) / 1000).toFixed(1)}s) tools=[${tools}]\n    ${answer.slice(0, 200).replace(/\n/g, " ")}`);
  assert.match(tools, /search_customers/);
  assert.match(answer, /Nakato|Grace/);

  t = Date.now();
  const c = await A.req("/api/assistant/conversations", { body: { message: "Add a new customer called Kato Supplies, phone +256700111222.", conversationId: q.body.data.conversationId } });
  console.log(`  proposal (${((Date.now() - t) / 1000).toFixed(1)}s) actions=${c.body.data?.proposedActionIds?.length}`);
  assert.ok(c.body.data.proposedActionIds.length >= 1, "a create_customer action is proposed");
  assert.equal(await db.customer.count({ where: { workspaceId: ws, name: { contains: "Kato" } } }), 0, "nothing created before confirmation");
  const conf = await A.req(`/api/assistant/actions/${c.body.data.proposedActionIds[0]}`, { body: { decision: "confirm" } });
  assert.equal(conf.body.data.status, "EXECUTED");
  assert.equal(await db.customer.count({ where: { workspaceId: ws, name: { contains: "Kato" } } }), 1);

  t = Date.now();
  const s = await A.req("/api/support/settings", { method: "PATCH", body: { widgetEnabled: true, aiEnabled: true } });
  await A.req("/api/support/knowledge", { body: { kind: "HOURS", title: "Opening hours", content: "We are open Monday to Saturday, 8am to 6pm. Closed on Sundays." } });
  const key = s.body.data.widgetKey;
  const visitor = new Client();
  const start = await visitor.req(`/api/widget/${key}/conversations`, { body: { name: "Visitor", message: "Are you open on Sunday?" } });
  const reply = await until(async () => {
    const r = await visitor.req(`/api/widget/${key}/messages`, { headers: { "x-visitor-token": start.body.data.token } });
    return r.body.data.messages.find((m: { sender: string }) => m.sender === "AI" || m.sender === "SYSTEM");
  }, "support reply");
  console.log(`  support (${((Date.now() - t) / 1000).toFixed(1)}s) ${reply.sender}: ${reply.body.slice(0, 160)}`);
  assert.equal(reply.sender, "AI");
  assert.match(reply.body, /closed|not open|Monday|Saturday/i);

  t = Date.now();
  await visitor.req(`/api/widget/${key}/messages`, { body: { token: start.body.data.token, body: "I was charged twice, I want a refund now." } });
  const esc = await until(() => db.conversation.findFirst({ where: { id: start.body.data.conversationId, escalated: true } }), "escalation");
  console.log(`  escalation (${((Date.now() - t) / 1000).toFixed(1)}s) escalated=${esc.escalated} aiEnabled=${esc.aiEnabled}`);

  console.log("\nClaude Code provider smoke test passed.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
