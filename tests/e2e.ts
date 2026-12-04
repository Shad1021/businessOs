/**
 * End-to-end API test against a running server backed by the TEST database.
 * Usage: TEST_BASE_URL=http://localhost:3100 DATABASE_URL=<test db> npx tsx tests/e2e.ts
 * Covers: auth, sessions, workspace isolation (cross-tenant access), RBAC, CRM, documents,
 * payments, PDFs, share links, expenses, rate limiting, CSRF origin checks.
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
if (!/_test\b|_test\?/.test(process.env.DATABASE_URL ?? "")) throw new Error("Refusing to run: DATABASE_URL must point at a *_test database.");
const db = new PrismaClient();
const run = Date.now().toString(36);
let passed = 0;

class Client {
  cookie = "";
  async req(path: string, init: { method?: string; body?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
    const res = await fetch(BASE + path, {
      method: init.method ?? (init.body !== undefined || init.form ? "POST" : "GET"),
      headers: { ...(init.form ? {} : { "Content-Type": "application/json" }), Origin: BASE, ...(this.cookie ? { Cookie: this.cookie } : {}), ...init.headers },
      body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
      redirect: "manual",
    });
    const set = res.headers.get("set-cookie");
    if (set) {
      const m = set.match(/businessos_session=([^;]*)/);
      if (m) this.cookie = m[1] ? `businessos_session=${m[1]}` : "";
    }
    const type = res.headers.get("content-type") ?? "";
    const body = type.includes("json") ? await res.json() : await res.arrayBuffer();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper: response bodies are asserted dynamically
    return { status: res.status, body: body as any, headers: res.headers };
  }
}

async function step(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}`); throw e; }
}

async function signup(label: string) {
  const c = new Client();
  const email = `${label}-${run}@example.test`;
  const r = await c.req("/api/auth/register", { body: { name: `${label} Tester`, email, password: "correct-horse-42" } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const w = await c.req("/api/workspace", { body: { name: `${label} Biz ${run}`, currency: "UGX", industry: "Retail" } });
  assert.equal(w.status, 201, JSON.stringify(w.body));
  return { c, email };
}

async function main() {
  console.log(`E2E against ${BASE}`);
  // Test database only (guarded above): reset rate-limit counters left by previous runs from localhost.
  await db.rateLimitHit.deleteMany({});
  await db.loginAttempt.deleteMany({});
  const A = await signup("alice");
  const B = await signup("bob");

  let customerId = "", productId = "", quoteId = "", invoiceId = "", paymentId = "", leadId = "";

  await step("unauthenticated API access is rejected with 401 (not 500)", async () => {
    const anon = new Client();
    assert.equal((await anon.req("/api/crm/customers")).status, 401);
    assert.equal((await anon.req("/api/crm/customers/whatever")).status, 401);
  });

  await step("cross-origin mutation is blocked", async () => {
    const r = await A.c.req("/api/crm/customers", { body: { name: "Evil" }, headers: { Origin: "https://evil.example" } });
    assert.equal(r.status, 403);
  });

  await step("create customer and list (existing response shape preserved)", async () => {
    const r = await A.c.req("/api/crm/customers", { body: { name: "Acme Traders", email: "acme@example.test", phone: "+256700000001", company: "Acme Ltd", type: "BUSINESS" } });
    assert.equal(r.status, 201); customerId = r.body.data.id;
    const l = await A.c.req("/api/crm/customers?search=acme");
    assert.equal(l.body.ok, true); assert.equal(l.body.data.length, 1); assert.equal(l.body.pagination.total, 1);
  });

  await step("workspace isolation: B cannot read, update or archive A's customer", async () => {
    assert.equal((await B.c.req(`/api/crm/customers/${customerId}`)).status, 404);
    assert.equal((await B.c.req(`/api/crm/customers/${customerId}`, { method: "PATCH", body: { name: "Hacked" } })).status, 404);
    assert.equal((await B.c.req(`/api/crm/customers/${customerId}`, { method: "DELETE" })).status, 404);
    assert.equal((await B.c.req("/api/crm/customers")).body.data.length, 0);
    assert.equal((await db.customer.findUnique({ where: { id: customerId } }))?.name, "Acme Traders");
  });

  await step("workspace switch rejects workspaces the user is not a member of", async () => {
    const aWs = (await db.customer.findUnique({ where: { id: customerId } }))!.workspaceId;
    assert.equal((await B.c.req("/api/workspace/switch", { body: { workspaceId: aWs } })).status, 404);
  });

  await step("product with inventory", async () => {
    const r = await A.c.req("/api/products", { body: { type: "PRODUCT", name: "Router X1", sku: `RX-${run}`, price: 250000, costPrice: 180000, trackInventory: true, stockQuantity: 5, lowStockThreshold: 2, taxRate: 18 } });
    assert.equal(r.status, 201, JSON.stringify(r.body)); productId = r.body.data.id;
    assert.equal((await B.c.req(`/api/products/${productId}`)).status, 404);
  });

  await step("lead → pipeline → convert", async () => {
    const r = await A.c.req("/api/crm/leads", { body: { name: "Jane Prospect", email: `jane-${run}@example.test`, value: 1200000, source: "Referral" } });
    assert.equal(r.status, 201, JSON.stringify(r.body)); leadId = r.body.data.id;
    const stages = (await A.c.req("/api/crm/stages")).body.data;
    const qualified = stages.find((s: { status: string }) => s.status === "QUALIFIED");
    const u = await A.c.req(`/api/crm/leads/${leadId}`, { method: "PATCH", body: { stageId: qualified.id } });
    assert.equal(u.body.data.status, "QUALIFIED");
    assert.equal((await B.c.req(`/api/crm/leads/${leadId}`, { method: "PATCH", body: { stageId: qualified.id } })).status, 404);
    const conv = await A.c.req(`/api/crm/leads/${leadId}/convert`, { body: {} });
    assert.equal(conv.status, 200, JSON.stringify(conv.body));
    assert.equal(conv.body.data.created, true);
  });

  await step("quotation: totals computed server-side, numbering on send, PDF, share accept, convert", async () => {
    const r = await A.c.req("/api/quotations", { body: { customerId, lines: [{ productId, description: "Router X1", quantity: 2, unitPrice: 250000, discountRate: 10, taxRate: 18 }, { description: "Installation", quantity: 1, unitPrice: 100000, taxRate: 0 }] } });
    assert.equal(r.status, 201, JSON.stringify(r.body)); quoteId = r.body.data.id;
    // 2×250000=500000, −10% = 450000, +18% = 81000 → 531000; + 100000 = 631000
    assert.equal(Number(r.body.data.total), 631000);
    assert.equal(Number(r.body.data.discountTotal), 50000);
    assert.equal(Number(r.body.data.tax), 81000);
    assert.match(r.body.data.number, /^DRAFT-/);
    const sent = await A.c.req(`/api/quotations/${quoteId}/actions`, { body: { action: "finalize" } });
    assert.match(sent.body.data.number, /^QT-\d{4}-0001$/);
    const pdf = await A.c.req(`/api/quotations/${quoteId}/pdf`);
    assert.equal(pdf.status, 200); assert.equal(pdf.headers.get("content-type"), "application/pdf");
    assert.equal(Buffer.from(pdf.body).subarray(0, 5).toString(), "%PDF-");
    assert.equal((await B.c.req(`/api/quotations/${quoteId}/pdf`)).status, 404);
    const token = (await db.businessDocument.findUnique({ where: { id: quoteId } }))!.shareToken!;
    const anon = new Client();
    const sharePdf = await anon.req(`/api/share/${token}/pdf`);
    assert.equal(sharePdf.status, 200);
    assert.equal((await anon.req(`/api/share/not-a-real-token-123456789/pdf`)).status, 404);
    const acc = await anon.req(`/api/share/${token}/respond`, { body: { decision: "ACCEPTED" } });
    assert.equal(acc.body.data.status, "ACCEPTED");
    const conv = await A.c.req(`/api/quotations/${quoteId}/actions`, { body: { action: "convert" } });
    invoiceId = conv.body.data.id;
    assert.equal(Number(conv.body.data.total), 631000);
    const again = await A.c.req(`/api/quotations/${quoteId}/actions`, { body: { action: "convert" } });
    assert.equal(again.body.data.id, invoiceId, "conversion is idempotent");
  });

  await step("invoice issue decrements stock; payments: partial, overpay rejected, full, void", async () => {
    const issued = await A.c.req(`/api/invoices/${invoiceId}/actions`, { body: { action: "finalize" } });
    assert.match(issued.body.data.number, /^INV-\d{4}-0001$/);
    assert.equal(Number((await db.product.findUnique({ where: { id: productId } }))!.stockQuantity), 3);
    const p1 = await A.c.req("/api/payments", { body: { invoiceId, amount: 300000, method: "MOBILE_MONEY", reference: "MM123" } });
    assert.equal(p1.status, 201, JSON.stringify(p1.body)); paymentId = p1.body.data.id;
    assert.match(p1.body.data.receiptNumber, /^RCT-\d{4}-0001$/);
    let inv = await A.c.req(`/api/invoices/${invoiceId}`);
    assert.equal(inv.body.data.status, "PARTIALLY_PAID"); assert.equal(Number(inv.body.data.balance), 331000);
    const over = await A.c.req("/api/payments", { body: { invoiceId, amount: 400000, method: "CASH" } });
    assert.equal(over.status, 400);
    assert.equal((await B.c.req("/api/payments", { body: { invoiceId, amount: 1, method: "CASH" } })).status, 404);
    await A.c.req("/api/payments", { body: { invoiceId, amount: 331000, method: "BANK_TRANSFER" } });
    inv = await A.c.req(`/api/invoices/${invoiceId}`);
    assert.equal(inv.body.data.status, "PAID");
    const receipt = await A.c.req(`/api/payments/${paymentId}/receipt`);
    assert.equal(Buffer.from(receipt.body).subarray(0, 5).toString(), "%PDF-");
    const v = await A.c.req(`/api/payments/${paymentId}/void`, { body: { reason: "Test reversal" } });
    assert.equal(v.status, 200);
    inv = await A.c.req(`/api/invoices/${invoiceId}`);
    assert.equal(inv.body.data.status, "PARTIALLY_PAID"); assert.equal(Number(inv.body.data.amountPaid), 331000);
    assert.equal((await A.c.req(`/api/invoices/${invoiceId}`, { method: "PUT", body: { customerId, lines: [{ description: "x", quantity: 1, unitPrice: 1 }] } })).status, 400, "issued invoices are immutable");
  });

  await step("archiving a customer keeps the record (no hard delete)", async () => {
    const r = await A.c.req(`/api/crm/customers/${customerId}`, { method: "DELETE" });
    assert.equal(r.body.data.archived, true);
    assert.ok((await db.customer.findUnique({ where: { id: customerId } }))?.archivedAt);
    assert.equal((await A.c.req("/api/crm/customers")).body.data.length, 1, "only the converted lead's customer remains active");
  });

  await step("expenses with category and CSV export", async () => {
    const cats = (await A.c.req("/api/expenses/categories")).body.data;
    const e = await A.c.req("/api/expenses", { body: { description: "Office rent", amount: 800000, spentAt: new Date().toISOString(), method: "BANK_TRANSFER", categoryId: cats[0].id } });
    assert.equal(e.status, 201, JSON.stringify(e.body)); assert.equal(e.body.data.status, "APPROVED");
    assert.equal((await B.c.req(`/api/expenses/${e.body.data.id}`, { method: "DELETE" })).status, 404);
    const csv = await A.c.req("/api/expenses/export");
    assert.match(Buffer.from(csv.body).toString(), /Office rent/);
  });

  await step("RBAC: invited STAFF member cannot record payments or manage members", async () => {
    const staffEmail = `staff-${run}@example.test`;
    const inv = await A.c.req("/api/workspace/invitations", { body: { email: staffEmail, role: "STAFF" } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    const mail = await db.emailMessage.findFirst({ where: { to: staffEmail }, orderBy: { createdAt: "desc" } });
    const token = mail!.text.match(/\/invite\/([\w-]+)/)![1];
    const S = new Client();
    await S.req("/api/auth/register", { body: { name: "Staff Person", email: staffEmail, password: "staff-pass-123" } });
    const acc = await S.req("/api/invitations/accept", { body: { token } });
    assert.equal(acc.status, 200, JSON.stringify(acc.body));
    assert.equal((await S.req("/api/crm/customers")).body.data.length, 1, "staff sees the workspace's customers");
    assert.equal((await S.req("/api/payments", { body: { invoiceId, amount: 1, method: "CASH" } })).status, 403);
    assert.equal((await S.req("/api/workspace/invitations", { body: { email: "x@example.test", role: "STAFF" } })).status, 403);
    assert.equal((await S.req("/api/workspace", { method: "PATCH", body: { name: "Renamed" } })).status, 403);
    const staffExpense = await S.req("/api/expenses", { body: { description: "Taxi", amount: 20000, spentAt: new Date().toISOString() } });
    assert.equal(staffExpense.body.data.status, "PENDING", "staff expenses need approval");
    assert.equal((await S.req("/api/invitations/accept", { body: { token } })).status, 400, "invitation is single use");
  });

  await step("website chat: visitor ↔ inbox, notes hidden from visitor, tenant isolation", async () => {
    const s = await A.c.req("/api/support/settings", { method: "PATCH", body: { widgetEnabled: true, aiEnabled: true, greeting: "Hi there" } });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const key = s.body.data.widgetKey;
    const frame = await fetch(`${BASE}/widget/${key}`);
    assert.equal(frame.status, 200);
    assert.match(frame.headers.get("content-security-policy") ?? "", /frame-ancestors \*/);
    assert.match(frame.headers.get("content-security-policy") ?? "", /script-src 'nonce-/);
    const visitor = new Client();
    const start = await visitor.req(`/api/widget/${key}/conversations`, { body: { name: "Visitor Vee", email: "vee@example.test", message: "Do you deliver to Entebbe?" } });
    assert.equal(start.status, 200, JSON.stringify(start.body));
    const vtoken = start.body.data.token, convId = start.body.data.conversationId;
    const list = await A.c.req("/api/inbox/conversations");
    assert.ok(list.body.data.some((c: { id: string }) => c.id === convId));
    assert.equal((await B.c.req(`/api/inbox/conversations/${convId}`)).status, 404);
    assert.equal((await B.c.req(`/api/inbox/conversations/${convId}/messages`, { body: { body: "hijack" } })).status, 404);
    await A.c.req(`/api/inbox/conversations/${convId}/messages`, { body: { body: "Internal: check courier", internal: true } });
    const reply = await A.c.req(`/api/inbox/conversations/${convId}/messages`, { body: { body: "Yes, we deliver to Entebbe daily." } });
    assert.equal(reply.status, 201);
    const thread = await A.c.req(`/api/inbox/conversations/${convId}`);
    assert.equal(thread.body.data.aiEnabled, false, "a human reply takes over from the AI");
    const seen = await visitor.req(`/api/widget/${key}/messages`, { headers: { "x-visitor-token": vtoken } });
    const bodies = seen.body.data.messages.map((m: { body: string }) => m.body);
    assert.ok(bodies.includes("Yes, we deliver to Entebbe daily."));
    assert.ok(!bodies.some((b: string) => b.includes("Internal")), "internal notes never reach the visitor");
    assert.equal((await visitor.req(`/api/widget/${key}/messages`, { headers: { "x-visitor-token": "x".repeat(30) } })).status, 401);
    await A.c.req("/api/support/settings", { method: "PATCH", body: { widgetEnabled: false } });
    assert.equal((await fetch(`${BASE}/widget/${key}`)).status, 404, "disabled widget is not served");
  });

  await step("knowledge base is workspace-scoped", async () => {
    const k = await A.c.req("/api/support/knowledge", { body: { kind: "HOURS", title: "Opening hours", content: "Mon–Sat 8am–6pm" } });
    assert.equal(k.status, 201);
    assert.equal((await B.c.req(`/api/support/knowledge/${k.body.data.id}`, { method: "DELETE" })).status, 404);
    assert.equal((await B.c.req("/api/support/knowledge")).body.data.length, 0);
  });

  await step("document upload: validation, background extraction, search, isolation", async () => {
    const { PDFDocument, StandardFonts } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    const f = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage().drawText("Supply contract. Payment deadline: 30 June 2026. Supplier: Nile Hardware Ltd.", { x: 40, y: 700, size: 11, font: f });
    const fd = new FormData();
    fd.set("file", new Blob([Buffer.from(await pdf.save())], { type: "application/pdf" }), "contract.pdf");
    fd.set("purpose", "DOCUMENT");
    const up = await A.c.req("/api/files", { form: fd });
    assert.equal(up.status, 201, JSON.stringify(up.body));
    const fileId = up.body.data.id;
    const bad = new FormData();
    bad.set("file", new Blob([Buffer.from("<html><script>alert(1)</script></html>")], { type: "application/pdf" }), "evil.pdf");
    assert.equal((await A.c.req("/api/files", { form: bad })).status, 415, "content sniffing rejects disguised files");
    let status = "";
    for (let i = 0; i < 30 && !["COMPLETED", "FAILED"].includes(status); i++) {
      await new Promise((r) => setTimeout(r, 500));
      status = (await A.c.req(`/api/files/${fileId}`)).body.data.extractionStatus;
    }
    assert.equal(status, "COMPLETED");
    const hits = await A.c.req(`/api/documents/search?q=${encodeURIComponent("payment deadline")}`);
    assert.ok(hits.body.data.some((h: { fileId: string; page: number }) => h.fileId === fileId && h.page === 1));
    assert.equal((await B.c.req(`/api/documents/search?q=${encodeURIComponent("payment deadline")}`)).body.data.length, 0);
    assert.equal((await B.c.req(`/api/files/${fileId}/download`)).status, 404);
    const dl = await A.c.req(`/api/files/${fileId}/download`);
    assert.equal(dl.headers.get("x-content-type-options"), "nosniff");
    assert.match(dl.headers.get("content-disposition") ?? "", /^attachment/);
    const ask = await A.c.req("/api/documents/ask", { body: { question: "What is the payment deadline?" } });
    assert.ok([200, 502, 503].includes(ask.status), `answers when AI is configured; otherwise a clear 502/503 (got ${ask.status})`);
  });

  await step("automation: lead.created → assign + task, run logged", async () => {
    // Automations are a paid feature: confirm Free is refused, then put the test workspace on Growth.
    const freeTry = await A.c.req("/api/automations", { body: { name: "Free plan try", trigger: "lead.created", actions: [{ type: "create_task", title: "Follow up" }] } });
    assert.equal(freeTry.status, 402, "Free plan cannot create automations");
    const wsA = (await db.workspaceMember.findFirst({ where: { user: { email: A.email } } }))!.workspaceId;
    await db.subscription.update({ where: { workspaceId: wsA }, data: { plan: "PROFESSIONAL", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) } });
    const rule = await A.c.req("/api/automations", { body: { name: "Assign & follow up", trigger: "lead.created", conditions: [{ field: "source", op: "eq", value: "Website" }], actions: [{ type: "assign_lead", roundRobin: true }, { type: "create_task", title: "Call {{name}}", dueInDays: 1 }] } });
    assert.equal(rule.status, 201, JSON.stringify(rule.body));
    assert.equal((await B.c.req(`/api/automations/${rule.body.data.id}`, { method: "DELETE" })).status, 404, "other workspaces cannot touch this rule");
    const lead = await A.c.req("/api/crm/leads", { body: { name: "Auto Lead", source: "Website" } });
    const skipped = await A.c.req("/api/crm/leads", { body: { name: "Other Lead", source: "Referral" } });
    let run = null;
    for (let i = 0; i < 30 && !run; i++) {
      await new Promise((r) => setTimeout(r, 500));
      run = await db.automationRun.findFirst({ where: { ruleId: rule.body.data.id, status: { in: ["SUCCEEDED", "FAILED"] } } });
    }
    assert.equal(run?.status, "SUCCEEDED", JSON.stringify(run));
    const l = await db.lead.findUnique({ where: { id: lead.body.data.id } });
    assert.ok(l?.assignedToId, "lead was assigned");
    assert.ok(await db.task.findFirst({ where: { leadId: lead.body.data.id, title: "Call Auto Lead", source: "AUTOMATION" } }));
    assert.equal(await db.automationRun.count({ where: { ruleId: rule.body.data.id } }), 1, "condition filtered the Referral lead");
    void skipped;
  });

  await step("billing never activates a paid plan without a verified payment", async () => {
    const before = (await A.c.req("/api/billing")).body.data.subscription;
    const c = await A.c.req("/api/billing/checkout", { body: { plan: "BUSINESS" } });
    assert.equal(c.status, 503, "no provider configured → no checkout");
    const ret = await fetch(`${BASE}/api/billing/return?tx_ref=bos_00000000-0000-0000-0000-000000000000&status=successful`, { redirect: "manual" });
    assert.match(ret.headers.get("location") ?? "", /payment=pending/, "a forged 'successful' redirect is not trusted");
    const after = (await A.c.req("/api/billing")).body.data.subscription;
    assert.equal(after.plan, before.plan);
    assert.notEqual(after.plan, "BUSINESS");
  });

  await step("cron endpoint requires the secret; AI endpoints degrade clearly", async () => {
    assert.equal((await new Client().req("/api/jobs/run", { body: {} })).status, 401);
    const a = await A.c.req("/api/assistant/conversations", { body: { message: "Which invoices are overdue?" } });
    assert.ok([200, 502, 503].includes(a.status), `assistant status ${a.status}`);
    assert.equal((await new Client().req("/api/webhooks/whatsapp", { body: { entry: [] } })).status, process.env.WHATSAPP_APP_SECRET ? 401 : 503);
  });

  await step("reports: CSV/PDF exports work and are role-protected", async () => {
    const csv = await A.c.req("/api/reports/export?kind=invoices&period=year");
    assert.match(Buffer.from(csv.body).toString(), /INV-\d{4}-0001/);
    const pdf = await A.c.req("/api/reports/pdf?period=month");
    assert.equal(Buffer.from(pdf.body).subarray(0, 5).toString(), "%PDF-");
  });

  await step("every dashboard page renders for the owner", async () => {
    const ids = { customer: (await db.customer.findFirst({ where: { name: "Jane Prospect" } }))!.id };
    const pages = ["/dashboard", "/dashboard/customers", `/dashboard/customers/${ids.customer}`, "/dashboard/leads", "/dashboard/leads?view=list", "/dashboard/products", "/dashboard/quotations", "/dashboard/quotations/new", `/dashboard/quotations/${quoteId}`, "/dashboard/invoices", "/dashboard/invoices/new", `/dashboard/invoices/${invoiceId}`, "/dashboard/payments", "/dashboard/expenses", "/dashboard/finance", "/dashboard/tasks", "/dashboard/notifications", "/dashboard/search?q=acme", "/dashboard/inbox", "/dashboard/documents", "/dashboard/assistant", "/dashboard/reports", "/dashboard/reports?period=custom&from=2026-01-01&to=2026-12-31", "/dashboard/automations", "/dashboard/settings", "/dashboard/settings/members", "/dashboard/settings/pipeline", "/dashboard/settings/support", "/dashboard/settings/whatsapp", "/dashboard/settings/billing", "/dashboard/settings/account", "/dashboard/settings/emails", "/dashboard/settings/audit"];
    for (const p of pages) {
      const r = await A.c.req(p);
      const html = Buffer.from(r.body).toString();
      assert.equal(r.status, 200, `${p} → ${r.status}`);
      assert.ok(!/<title>[^<]*(404|500|Error)[^<]*<\/title>/i.test(html) && !/Application error: a (server|client)-side exception/.test(html), `${p} rendered an error`);
    }
    const anon = await new Client().req("/dashboard/finance");
    assert.equal(anon.status, 307);
  });

  await step("sessions: logout revokes the server-side session", async () => {
    const C = new Client();
    await C.req("/api/auth/login", { body: { email: A.email, password: "correct-horse-42" } });
    const saved = C.cookie;
    assert.equal((await C.req("/api/crm/customers")).status, 200);
    await C.req("/api/auth/logout", { body: {} });
    C.cookie = saved;
    assert.equal((await C.req("/api/crm/customers")).status, 401, "stolen cookie is useless after logout");
  });

  await step("password reset: token single-use, old sessions revoked", async () => {
    const anon = new Client();
    await anon.req("/api/auth/forgot-password", { body: { email: B.email } });
    const mail = await db.emailMessage.findFirst({ where: { to: B.email, template: "password-reset" }, orderBy: { createdAt: "desc" } });
    const token = mail!.text.match(/token=([\w-]+)/)![1];
    assert.equal((await anon.req("/api/auth/reset-password", { body: { token, password: "new-password-99" } })).status, 200);
    assert.equal((await anon.req("/api/auth/reset-password", { body: { token, password: "another-pass-99" } })).status, 400);
    assert.equal((await B.c.req("/api/crm/customers")).status, 401);
    const C = new Client();
    assert.equal((await C.req("/api/auth/login", { body: { email: B.email, password: "new-password-99" } })).status, 200);
  });

  await step("login rate limiting locks after repeated failures", async () => {
    const C = new Client();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await C.req("/api/auth/login", { body: { email: A.email, password: "wrong-password" } })).status);
    assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
    assert.equal(statuses[5], 429);
  });

  console.log(`\n${passed} checks passed.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
