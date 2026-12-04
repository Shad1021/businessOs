import { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";

export const PERIODS = { today: "Today", week: "This week", month: "This month", last_month: "Last month", quarter: "This quarter", year: "This year", custom: "Custom range" } as const;
export type PeriodKey = keyof typeof PERIODS;

/** Resolves a reporting period to [from, to) boundaries (server local time). */
export function periodRange(key: string | undefined, fromParam?: string, toParam?: string) {
  const now = new Date();
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let period: PeriodKey = (key && key in PERIODS ? key : "month") as PeriodKey;
  let from: Date;
  let to: Date = new Date(start(now).getTime() + 86_400_000);
  switch (period) {
    case "today": from = start(now); break;
    case "week": { const d = start(now); const dow = (d.getDay() + 6) % 7; from = new Date(d.getTime() - dow * 86_400_000); break; }
    case "last_month": from = new Date(now.getFullYear(), now.getMonth() - 1, 1); to = new Date(now.getFullYear(), now.getMonth(), 1); break;
    case "quarter": from = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1); break;
    case "year": from = new Date(now.getFullYear(), 0, 1); break;
    case "custom": {
      const f = fromParam ? new Date(fromParam) : null;
      const t = toParam ? new Date(toParam) : null;
      if (f && t && !Number.isNaN(f.getTime()) && !Number.isNaN(t.getTime()) && f <= t) { from = start(f); to = new Date(start(t).getTime() + 86_400_000); }
      else { period = "month"; from = new Date(now.getFullYear(), now.getMonth(), 1); }
      break;
    }
    default: from = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return { period, from, to, label: PERIODS[period] };
}

const COUNTED = Prisma.sql`('ISSUED','SENT','PARTIALLY_PAID','OVERDUE','PAID')`;
const toNum = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

type Money = { currency: string; amount: number };

async function sumByCurrency(query: Prisma.Sql): Promise<Money[]> {
  const rows = await db.$queryRaw<{ currency: string; amount: Prisma.Decimal | null }[]>(query);
  return rows.map((r) => ({ currency: r.currency, amount: toNum(r.amount) }));
}

export function pick(list: Money[], currency: string) {
  return list.find((m) => m.currency === currency)?.amount ?? 0;
}

/**
 * Financial summary for a period. Definitions:
 * - invoiced: totals of invoices issued in the period (accrual view, excludes drafts/cancelled)
 * - collected: payments recorded in the period (cash view, excludes voided)
 * - expenses: approved expenses dated in the period
 * - outstanding/overdue: current open balances (not period-bound)
 */
export async function financialSummary(workspaceId: string, from: Date, to: Date) {
  const [invoiced, collected, expenses, outstanding, overdue, pendingExpenses] = await Promise.all([
    sumByCurrency(Prisma.sql`SELECT currency, SUM(total) AS amount FROM "BusinessDocument" WHERE "workspaceId" = ${workspaceId} AND type = 'INVOICE' AND status::text IN ${COUNTED} AND "issueDate" >= ${from} AND "issueDate" < ${to} GROUP BY currency`),
    sumByCurrency(Prisma.sql`SELECT currency, SUM(amount) AS amount FROM "Payment" WHERE "workspaceId" = ${workspaceId} AND status = 'RECORDED' AND "paidAt" >= ${from} AND "paidAt" < ${to} GROUP BY currency`),
    sumByCurrency(Prisma.sql`SELECT currency, SUM(amount) AS amount FROM "Expense" WHERE "workspaceId" = ${workspaceId} AND status = 'APPROVED' AND "spentAt" >= ${from} AND "spentAt" < ${to} GROUP BY currency`),
    sumByCurrency(Prisma.sql`SELECT currency, SUM(total - "amountPaid") AS amount FROM "BusinessDocument" WHERE "workspaceId" = ${workspaceId} AND type = 'INVOICE' AND status::text IN ('ISSUED','SENT','PARTIALLY_PAID','OVERDUE') GROUP BY currency`),
    db.$queryRaw<{ currency: string; amount: Prisma.Decimal | null; count: bigint }[]>`SELECT currency, SUM(total - "amountPaid") AS amount, COUNT(*) AS count FROM "BusinessDocument" WHERE "workspaceId" = ${workspaceId} AND type = 'INVOICE' AND status::text IN ('ISSUED','SENT','PARTIALLY_PAID','OVERDUE') AND "dueDate" < ${new Date(new Date().setHours(0, 0, 0, 0))} GROUP BY currency`,
    db.expense.count({ where: { workspaceId, status: "PENDING" } }),
  ]);
  return {
    invoiced,
    collected,
    expenses,
    outstanding,
    overdue: overdue.map((r) => ({ currency: r.currency, amount: toNum(r.amount), count: Number(r.count) })),
    pendingExpenses,
  };
}

/** Month-by-month series for the base currency (empty months are included as zero, never invented). */
export async function monthlySeries(workspaceId: string, currency: string, months = 6) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  const [inv, pay, exp, cust] = await Promise.all([
    db.$queryRaw<{ m: Date; v: Prisma.Decimal }[]>`SELECT date_trunc('month', "issueDate") AS m, SUM(total) AS v FROM "BusinessDocument" WHERE "workspaceId" = ${workspaceId} AND type = 'INVOICE' AND currency = ${currency} AND status::text IN ${COUNTED} AND "issueDate" >= ${start} GROUP BY 1`,
    db.$queryRaw<{ m: Date; v: Prisma.Decimal }[]>`SELECT date_trunc('month', "paidAt") AS m, SUM(amount) AS v FROM "Payment" WHERE "workspaceId" = ${workspaceId} AND currency = ${currency} AND status = 'RECORDED' AND "paidAt" >= ${start} GROUP BY 1`,
    db.$queryRaw<{ m: Date; v: Prisma.Decimal }[]>`SELECT date_trunc('month', "spentAt") AS m, SUM(amount) AS v FROM "Expense" WHERE "workspaceId" = ${workspaceId} AND currency = ${currency} AND status = 'APPROVED' AND "spentAt" >= ${start} GROUP BY 1`,
    db.$queryRaw<{ m: Date; v: bigint }[]>`SELECT date_trunc('month', "createdAt") AS m, COUNT(*) AS v FROM "Customer" WHERE "workspaceId" = ${workspaceId} AND "createdAt" >= ${start} GROUP BY 1`,
  ]);
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
  const toMap = (rows: { m: Date; v: unknown }[]) => new Map(rows.map((r) => [key(new Date(r.m)), toNum(r.v)]));
  const [mi, mp, me, mc] = [toMap(inv), toMap(pay), toMap(exp), toMap(cust)];
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    const k = key(d);
    return {
      month: d,
      label: d.toLocaleString("en-GB", { month: "short" }),
      invoiced: mi.get(k) ?? 0,
      collected: mp.get(k) ?? 0,
      expenses: me.get(k) ?? 0,
      newCustomers: mc.get(k) ?? 0,
    };
  });
}

export async function salesSummary(workspaceId: string, from: Date, to: Date) {
  const [created, won, lost, openPipeline, newCustomers, quotes, byStage, bySource] = await Promise.all([
    db.lead.count({ where: { workspaceId, createdAt: { gte: from, lt: to } } }),
    db.lead.count({ where: { workspaceId, status: "WON", closedAt: { gte: from, lt: to } } }),
    db.lead.count({ where: { workspaceId, status: "LOST", closedAt: { gte: from, lt: to } } }),
    db.lead.aggregate({ where: { workspaceId, status: { notIn: ["WON", "LOST"] } }, _sum: { value: true }, _count: true }),
    db.customer.count({ where: { workspaceId, createdAt: { gte: from, lt: to } } }),
    db.businessDocument.groupBy({ by: ["status"], where: { workspaceId, type: "QUOTATION", issueDate: { gte: from, lt: to }, status: { not: "DRAFT" } }, _count: true, _sum: { total: true } }),
    db.$queryRaw<{ name: string; position: number; count: bigint; value: Prisma.Decimal | null }[]>`SELECT s.name, s.position, COUNT(l.id) AS count, SUM(l.value) AS value FROM "PipelineStage" s LEFT JOIN "Lead" l ON l."stageId" = s.id WHERE s."workspaceId" = ${workspaceId} GROUP BY s.id, s.name, s.position ORDER BY s.position`,
    db.$queryRaw<{ source: string | null; count: bigint; won: bigint }[]>`SELECT source, COUNT(*) AS count, COUNT(*) FILTER (WHERE status = 'WON') AS won FROM "Lead" WHERE "workspaceId" = ${workspaceId} AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY source ORDER BY count DESC LIMIT 10`,
  ]);
  const closed = won + lost;
  const quoteSent = quotes.reduce((a, q) => a + q._count, 0);
  const quoteAccepted = quotes.find((q) => q.status === "ACCEPTED")?._count ?? 0;
  return {
    leadsCreated: created,
    won,
    lost,
    winRate: closed ? won / closed : null,
    openLeads: openPipeline._count,
    pipelineValue: toNum(openPipeline._sum.value),
    newCustomers,
    quotationsSent: quoteSent,
    quotationAcceptance: quoteSent ? quoteAccepted / quoteSent : null,
    byStage: byStage.map((s) => ({ name: s.name, count: Number(s.count), value: toNum(s.value) })),
    bySource: bySource.map((s) => ({ source: s.source ?? "Unspecified", count: Number(s.count), won: Number(s.won) })),
  };
}

export async function topProducts(workspaceId: string, from: Date, to: Date, currency: string, take = 10) {
  const rows = await db.$queryRaw<{ name: string; quantity: Prisma.Decimal; revenue: Prisma.Decimal }[]>`
    SELECT COALESCE(p.name, li.description) AS name, SUM(li.quantity) AS quantity, SUM(li.total) AS revenue
    FROM "DocumentLineItem" li
    JOIN "BusinessDocument" d ON d.id = li."documentId"
    LEFT JOIN "Product" p ON p.id = li."productId"
    WHERE d."workspaceId" = ${workspaceId} AND d.type = 'INVOICE' AND d.currency = ${currency} AND d.status::text IN ${COUNTED}
      AND d."issueDate" >= ${from} AND d."issueDate" < ${to}
    GROUP BY 1 ORDER BY revenue DESC LIMIT ${take}`;
  return rows.map((r) => ({ name: r.name, quantity: toNum(r.quantity), revenue: toNum(r.revenue) }));
}

export async function expensesByCategory(workspaceId: string, from: Date, to: Date, currency: string) {
  const rows = await db.$queryRaw<{ name: string | null; amount: Prisma.Decimal; count: bigint }[]>`
    SELECT c.name, SUM(e.amount) AS amount, COUNT(*) AS count FROM "Expense" e LEFT JOIN "ExpenseCategory" c ON c.id = e."categoryId"
    WHERE e."workspaceId" = ${workspaceId} AND e.status = 'APPROVED' AND e.currency = ${currency} AND e."spentAt" >= ${from} AND e."spentAt" < ${to}
    GROUP BY c.name ORDER BY amount DESC`;
  return rows.map((r) => ({ name: r.name ?? "Uncategorised", amount: toNum(r.amount), count: Number(r.count) }));
}

export async function invoiceStatusBreakdown(workspaceId: string, from: Date, to: Date) {
  const rows = await db.businessDocument.groupBy({ by: ["status", "currency"], where: { workspaceId, type: "INVOICE", issueDate: { gte: from, lt: to }, status: { not: "DRAFT" } }, _count: true, _sum: { total: true, amountPaid: true } });
  return rows.map((r) => ({ status: r.status, currency: r.currency, count: r._count, total: toNum(r._sum.total), paid: toNum(r._sum.amountPaid) }));
}

export async function topCustomers(workspaceId: string, from: Date, to: Date, currency: string, take = 10) {
  const rows = await db.$queryRaw<{ id: string; name: string; amount: Prisma.Decimal }[]>`
    SELECT c.id, c.name, SUM(p.amount) AS amount FROM "Payment" p JOIN "Customer" c ON c.id = p."customerId"
    WHERE p."workspaceId" = ${workspaceId} AND p.status = 'RECORDED' AND p.currency = ${currency} AND p."paidAt" >= ${from} AND p."paidAt" < ${to}
    GROUP BY c.id, c.name ORDER BY amount DESC LIMIT ${take}`;
  return rows.map((r) => ({ id: r.id, name: r.name, amount: toNum(r.amount) }));
}
