import { db } from "@/lib/db/prisma";
import { formatDate, formatMoney } from "@/lib/format";
import { expensesByCategory, financialSummary, invoiceStatusBreakdown, monthlySeries, periodRange, pick, salesSummary, topCustomers, topProducts } from "./analytics";
import type { ReportSection } from "@/lib/pdf/report";

export async function buildReport(workspaceId: string, currency: string, sp: { period?: string; from?: string; to?: string }) {
  const range = periodRange(sp.period, sp.from, sp.to);
  const [finance, sales, products, customers, expenses, invoices, series] = await Promise.all([
    financialSummary(workspaceId, range.from, range.to),
    salesSummary(workspaceId, range.from, range.to),
    topProducts(workspaceId, range.from, range.to, currency),
    topCustomers(workspaceId, range.from, range.to, currency),
    expensesByCategory(workspaceId, range.from, range.to, currency),
    invoiceStatusBreakdown(workspaceId, range.from, range.to),
    monthlySeries(workspaceId, currency, 12),
  ]);
  return { range, finance, sales, products, customers, expenses, invoices, series, currency };
}

export function reportSections(r: Awaited<ReturnType<typeof buildReport>>): ReportSection[] {
  const c = r.currency;
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  return [
    { title: "Summary", columns: ["Measure", "Value"], rows: [
      ["Invoiced", formatMoney(pick(r.finance.invoiced, c), c)],
      ["Payments collected", formatMoney(pick(r.finance.collected, c), c)],
      ["Approved expenses", formatMoney(pick(r.finance.expenses, c), c)],
      ["Net (collected - expenses)", formatMoney(pick(r.finance.collected, c) - pick(r.finance.expenses, c), c)],
      ["Outstanding today", formatMoney(pick(r.finance.outstanding, c), c)],
      ["New customers", String(r.sales.newCustomers)],
      ["Leads created", String(r.sales.leadsCreated)],
      ["Leads won / lost", `${r.sales.won} / ${r.sales.lost}`],
      ["Win rate", pct(r.sales.winRate)],
      ["Quotation acceptance", pct(r.sales.quotationAcceptance)],
    ], note: `Amounts in ${c} only; other currencies are not converted.` },
    { title: "Invoices by status", columns: ["Status", "Count", "Total", "Paid"], rows: r.invoices.filter((i) => i.currency === c).map((i) => [i.status.replace(/_/g, " ").toLowerCase(), String(i.count), formatMoney(i.total, c), formatMoney(i.paid, c)]) },
    { title: "Top products & services", columns: ["Item", "Quantity", "Revenue"], rows: r.products.map((p) => [p.name, p.quantity.toLocaleString(), formatMoney(p.revenue, c)]) },
    { title: "Top customers by payments", columns: ["Customer", "Paid"], rows: r.customers.map((x) => [x.name, formatMoney(x.amount, c)]) },
    { title: "Expenses by category", columns: ["Category", "Entries", "Amount"], rows: r.expenses.map((e) => [e.name, String(e.count), formatMoney(e.amount, c)]) },
    { title: "Pipeline by stage (current)", columns: ["Stage", "Leads", "Value"], rows: r.sales.byStage.map((s) => [s.name, String(s.count), formatMoney(s.value, c)]) },
    { title: "Leads by source", columns: ["Source", "Leads", "Won"], rows: r.sales.bySource.map((s) => [s.source, String(s.count), String(s.won)]) },
    { title: "Last 12 months", columns: ["Month", "Invoiced", "Collected", "Expenses", "New customers"], rows: r.series.map((m) => [m.month.toLocaleString("en-GB", { month: "short", year: "numeric" }), formatMoney(m.invoiced, c), formatMoney(m.collected, c), formatMoney(m.expenses, c), String(m.newCustomers)]) },
  ];
}

/** Raw record exports (CSV). */
export async function exportRows(workspaceId: string, kind: string, from: Date, to: Date): Promise<{ header: string[]; rows: (string | number | null)[][] } | null> {
  const d = (v: Date | null) => (v ? v.toISOString().slice(0, 10) : "");
  switch (kind) {
    case "invoices": {
      const rows = await db.businessDocument.findMany({ where: { workspaceId, type: "INVOICE", status: { not: "DRAFT" }, issueDate: { gte: from, lt: to } }, orderBy: { issueDate: "asc" } });
      return { header: ["Number", "Customer", "Issue date", "Due date", "Status", "Currency", "Subtotal", "Discount", "Tax", "Total", "Paid", "Balance"], rows: rows.map((r) => [r.number, r.customerName, d(r.issueDate), d(r.dueDate), r.status, r.currency, r.subtotal.toString(), r.discountTotal.toString(), r.tax.toString(), r.total.toString(), r.amountPaid.toString(), r.total.minus(r.amountPaid).toString()]) };
    }
    case "quotations": {
      const rows = await db.businessDocument.findMany({ where: { workspaceId, type: "QUOTATION", status: { not: "DRAFT" }, issueDate: { gte: from, lt: to } }, orderBy: { issueDate: "asc" } });
      return { header: ["Number", "Customer", "Date", "Valid until", "Status", "Currency", "Total"], rows: rows.map((r) => [r.number, r.customerName, d(r.issueDate), d(r.dueDate), r.status, r.currency, r.total.toString()]) };
    }
    case "payments": {
      const rows = await db.payment.findMany({ where: { workspaceId, paidAt: { gte: from, lt: to } }, orderBy: { paidAt: "asc" }, include: { customer: { select: { name: true } }, invoice: { select: { number: true } } } });
      return { header: ["Receipt", "Date", "Customer", "Invoice", "Method", "Reference", "Currency", "Amount", "Status"], rows: rows.map((r) => [r.receiptNumber, d(r.paidAt), r.customer?.name ?? "", r.invoice?.number ?? "", r.method, r.reference, r.currency, r.amount.toString(), r.status]) };
    }
    case "expenses": {
      const rows = await db.expense.findMany({ where: { workspaceId, spentAt: { gte: from, lt: to } }, orderBy: { spentAt: "asc" }, include: { category: true } });
      return { header: ["Date", "Description", "Vendor", "Category", "Method", "Currency", "Amount", "Status"], rows: rows.map((r) => [d(r.spentAt), r.description, r.vendor, r.category?.name ?? "", r.method, r.currency, r.amount.toString(), r.status]) };
    }
    case "customers": {
      const rows = await db.customer.findMany({ where: { workspaceId, createdAt: { gte: from, lt: to } }, orderBy: { createdAt: "asc" } });
      return { header: ["Name", "Type", "Company", "Email", "Phone", "Address", "Added", "Archived"], rows: rows.map((r) => [r.name, r.type, r.company, r.email, r.phone, r.address, d(r.createdAt), r.archivedAt ? "yes" : ""]) };
    }
    case "leads": {
      const rows = await db.lead.findMany({ where: { workspaceId, createdAt: { gte: from, lt: to } }, orderBy: { createdAt: "asc" }, include: { stage: true } });
      return { header: ["Name", "Company", "Email", "Phone", "Source", "Stage", "Status", "Priority", "Value", "Currency", "Created", "Closed"], rows: rows.map((r) => [r.name, r.company, r.email, r.phone, r.source, r.stage?.name ?? "", r.status, r.priority, r.value?.toString() ?? "", r.currency, d(r.createdAt), d(r.closedAt)]) };
    }
    default:
      return null;
  }
}

export const describeRange = (from: Date, to: Date) => `${formatDate(from)} – ${formatDate(new Date(to.getTime() - 1))}`;
