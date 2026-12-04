import Link from "next/link";
import { Download, Search } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { expenseListSchema, listExpenses } from "@/lib/services/expenses";
import { METHOD_LABEL } from "@/lib/services/payments";
import { expensesByCategory } from "@/lib/services/analytics";
import { formatDate, formatMoney } from "@/lib/format";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { ExpenseButton } from "@/components/finance/expense-form";
import { BarList } from "@/components/charts";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const q = expenseListSchema.parse(sp);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const [{ expenses, totals, pagination }, categories, byCategory] = await Promise.all([
    listExpenses(ctx.workspaceId, q),
    db.expenseCategory.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    expensesByCategory(ctx.workspaceId, monthStart, nextMonth, ctx.workspace.currency),
  ]);
  const approver = can(ctx.role, "expenses.approve");
  const needsApproval = !approver && process.env.EXPENSE_APPROVAL_FOR_STAFF !== "false";
  const exportQs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]).toString();
  const filtered = Boolean(q.search || q.categoryId || q.status || q.from || q.to);

  return (
    <>
      <PageHeader title="Expenses" description="Business spending, with receipts and approvals."
        actions={<>
          {can(ctx.role, "finance.view") && <a className="btn" href={`/api/expenses/export${exportQs ? `?${exportQs}` : ""}`}><Download size={14} /> CSV</a>}
          <ExpenseButton categories={categories} currency={ctx.workspace.currency} needsApproval={needsApproval} />
        </>} />
      <div className="layout-main-aside">
        <section className="card">
          <FilterForm>
            <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Description, vendor or reference" aria-label="Search expenses" /></label>
            <select name="categoryId" className="select" defaultValue={q.categoryId ?? ""} aria-label="Category"><option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select name="status" className="select" defaultValue={q.status ?? ""} aria-label="Status"><option value="">Any status</option><option value="PENDING">Pending approval</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select>
            <input type="date" name="from" className="input" defaultValue={sp.from ?? ""} aria-label="From" />
            <input type="date" name="to" className="input" defaultValue={sp.to ?? ""} aria-label="To" />
            {filtered && <Link href="/dashboard/expenses" className="text-link">Clear</Link>}
          </FilterForm>
          {expenses.length === 0 ? (
            <EmptyState title={filtered ? "No matching expenses" : "No expenses recorded"}>{filtered ? "Try different filters." : "Record rent, transport, supplies and other costs to see where money goes."}</EmptyState>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Expense</th><th>Category</th><th>Date</th><th>Status</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>{expenses.map((e) => (
                <tr key={e.id}>
                  <td><strong className="cell-title">{e.description}</strong><span className="cell-sub">{[e.vendor, METHOD_LABEL[e.method], e.reference].filter(Boolean).join(" · ")}</span></td>
                  <td className="muted">{e.category?.name ?? "—"}</td>
                  <td className="muted nowrap">{formatDate(e.spentAt)}</td>
                  <td><StatusBadge status={e.status} /></td>
                  <td className="num">{formatMoney(e.amount, e.currency)}</td>
                  <td className="num"><span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                    {e.receiptFileId && <a className="btn btn-sm btn-ghost" href={`/api/files/${e.receiptFileId}/download?inline=1`} target="_blank" rel="noreferrer">Receipt</a>}
                    {approver && e.status === "PENDING" && <>
                      <ActionButton url={`/api/expenses/${e.id}/review`} body={{ decision: "APPROVED" }} className="btn btn-sm" success="Approved.">Approve</ActionButton>
                      <ActionButton url={`/api/expenses/${e.id}/review`} body={{ decision: "REJECTED" }} className="btn btn-sm btn-ghost" success="Rejected.">Reject</ActionButton>
                    </>}
                    {(approver || (e.createdById === ctx.userId && e.status === "PENDING")) && <>
                      <ExpenseButton categories={categories} currency={ctx.workspace.currency} needsApproval={false} initial={{ ...e, amount: Number(e.amount), spentAt: e.spentAt.toISOString() }} />
                      <ActionButton url={`/api/expenses/${e.id}`} method="DELETE" className="btn btn-sm btn-ghost" confirm="Delete this expense?" success="Expense deleted.">Delete</ActionButton>
                    </>}
                  </span></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <div className="card-footer"><span>{totals.map((t) => `${formatMoney(t.amount, t.currency)}`).join(" · ") || "No totals"} <span className="subtle">(excluding rejected)</span></span></div>
          <Pagination {...pagination} basePath="/dashboard/expenses" params={sp} noun="expenses" />
        </section>
        <aside className="card">
          <div className="card-header"><div><h3>This month by category</h3><p>Approved, {ctx.workspace.currency}</p></div></div>
          <div className="card-body">{byCategory.length ? <BarList items={byCategory.map((c) => ({ label: c.name, value: c.amount }))} currency={ctx.workspace.currency} ink /> : <p className="small muted" style={{ margin: 0 }}>No approved expenses this month.</p>}</div>
        </aside>
      </div>
    </>
  );
}
