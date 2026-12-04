import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { financialSummary, monthlySeries, pick, salesSummary } from "@/lib/services/analytics";
import { lowStockProducts } from "@/lib/services/products";
import { withAuthors } from "@/lib/services/activity";
import { formatDate, formatMoney, relativeTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ColumnChart } from "@/components/charts";

export const metadata = { title: "Overview" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const ctx = await requirePageWorkspace();
  const { denied } = await searchParams;
  const { workspaceId } = ctx;
  const currency = ctx.workspace.currency;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const showFinance = can(ctx.role, "finance.view");

  const [customers, finance, sales, series, overdueInvoices, followUps, lowStock, tasks, activities, openConversations, awaitingQuotes] = await Promise.all([
    db.customer.count({ where: { workspaceId, archivedAt: null } }),
    financialSummary(workspaceId, monthStart, tomorrow),
    salesSummary(workspaceId, monthStart, tomorrow),
    monthlySeries(workspaceId, currency, 6),
    db.businessDocument.findMany({
      where: { workspaceId, type: "INVOICE", status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lt: new Date(now.getFullYear(), now.getMonth(), now.getDate()) } },
      orderBy: { dueDate: "asc" }, take: 6,
      select: { id: true, number: true, customerName: true, total: true, amountPaid: true, currency: true, dueDate: true },
    }),
    db.lead.findMany({ where: { workspaceId, status: { notIn: ["WON", "LOST"] }, followUpAt: { lt: new Date(now.getTime() + 3 * 86_400_000) } }, orderBy: { followUpAt: "asc" }, take: 6, select: { id: true, name: true, company: true, followUpAt: true } }),
    lowStockProducts(workspaceId, 5),
    db.task.findMany({ where: { workspaceId, status: "OPEN", OR: [{ assigneeId: ctx.userId }, { assigneeId: null }] }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }], take: 5 }),
    db.activity.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 8, include: { customer: { select: { id: true, name: true } }, lead: { select: { id: true, name: true } } } }),
    db.conversation.count({ where: { workspaceId, status: "OPEN" } }),
    // Sent quotations still waiting for the customer's answer (not yet expired), oldest first.
    db.businessDocument.findMany({
      where: { workspaceId, type: "QUOTATION", status: "SENT", OR: [{ dueDate: null }, { dueDate: { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) } }] },
      orderBy: { issueDate: "asc" }, take: 5,
      select: { id: true, number: true, customerName: true, total: true, currency: true, issueDate: true },
    }),
  ]);
  const recent = await withAuthors(activities);
  const hasMoney = series.some((s) => s.invoiced || s.collected || s.expenses);
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening";

  return (
    <>
      {denied && <div className="alert alert-warning" style={{ marginBottom: 16 }}>You do not have permission to open that page.</div>}
      <PageHeader
        title={`${greeting}, ${ctx.session.name.split(" ")[0]}`}
        description={`What needs your attention at ${ctx.workspace.name} today, and how this month is going.`}
        actions={<>
          <Link href="/dashboard/invoices/new" className="btn"><Plus size={15} /> Invoice</Link>
          <Link href="/dashboard/quotations/new" className="btn btn-primary"><Plus size={15} /> Quotation</Link>
        </>}
      />

      <section className="metrics" aria-label="Key figures this month">
        {showFinance ? (
          <>
            <div className="metric"><div className="metric-label">Payments collected</div><div className="metric-value">{formatMoney(pick(finance.collected, currency), currency)}</div><div className="metric-note">Recorded this month</div></div>
            <div className="metric"><Link href="/dashboard/invoices?status=OPEN"><div className="metric-label">Outstanding invoices</div><div className="metric-value">{formatMoney(pick(finance.outstanding, currency), currency)}</div><div className="metric-note">{finance.overdue.find((o) => o.currency === currency)?.count ?? 0} overdue</div></Link></div>
          </>
        ) : (
          <>
            <div className="metric"><Link href="/dashboard/customers"><div className="metric-label">Customers</div><div className="metric-value">{customers.toLocaleString()}</div><div className="metric-note">Active records</div></Link></div>
            <div className="metric"><Link href="/dashboard/inbox"><div className="metric-label">Open conversations</div><div className="metric-value">{openConversations}</div><div className="metric-note">Waiting in the inbox</div></Link></div>
          </>
        )}
        <div className="metric"><Link href="/dashboard/leads"><div className="metric-label">Open pipeline</div><div className="metric-value">{formatMoney(sales.pipelineValue, currency)}</div><div className="metric-note">{sales.openLeads} open leads</div></Link></div>
        <div className="metric"><Link href="/dashboard/customers"><div className="metric-label">New customers</div><div className="metric-value">{sales.newCustomers}</div><div className="metric-note">{customers.toLocaleString()} in total</div></Link></div>
      </section>

      <div className="layout-main-aside">
        <div className="stack">
          {showFinance && (
            <section className="card">
              <div className="card-header"><div><h2>Invoiced vs collected</h2><p>Last 6 months, {currency}. Figures come from recorded invoices and payments.</p></div><Link href="/dashboard/finance" className="text-link">Finance <ArrowUpRight size={13} /></Link></div>
              <div className="card-body">
                {hasMoney ? (
                  <ColumnChart currency={currency} data={series.map((s) => ({ label: s.label, a: s.invoiced, b: s.collected }))} aLabel="Invoiced" bLabel="Collected" />
                ) : (
                  <p className="muted small" style={{ margin: 0 }}>No invoices or payments yet. Issue your first invoice and the trend will appear here.</p>
                )}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-header"><h2>Overdue invoices</h2><Link href="/dashboard/invoices?status=OVERDUE" className="text-link">View all <ArrowUpRight size={13} /></Link></div>
            {overdueInvoices.length ? (
              <div className="table-wrap"><table className="table"><thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th className="num">Balance</th></tr></thead><tbody>
                {overdueInvoices.map((i) => (
                  <tr key={i.id}><td><Link className="row-link" href={`/dashboard/invoices/${i.id}`}><strong>{i.number}</strong></Link></td><td>{i.customerName ?? "—"}</td><td><span className="badge badge-danger">{formatDate(i.dueDate)}</span></td><td className="num">{formatMoney(i.total.minus(i.amountPaid), i.currency)}</td></tr>
                ))}
              </tbody></table></div>
            ) : <div className="card-body muted small">No overdue invoices.</div>}
          </section>

          <section className="card">
            <div className="card-header"><h2>Recent activity</h2></div>
            {recent.length ? (
              <ul className="timeline" style={{ padding: "0 18px" }}>
                {recent.map((a) => (
                  <li key={a.id}>
                    <span className={`tl-dot${a.type === "NOTE" ? " note" : ""}`} />
                    <div>
                      <p>{a.body}</p>
                      <small>
                        {a.customer ? <Link href={`/dashboard/customers/${a.customer.id}`}>{a.customer.name}</Link> : a.lead ? <Link href={`/dashboard/leads/${a.lead.id}`}>{a.lead.name}</Link> : null}
                        {" · "}{a.authorName} · {relativeTime(a.createdAt)}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <div className="card-body muted small">Activity from customers, leads, documents and payments will appear here.</div>}
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <div className="card-header"><h3>My tasks</h3><Link href="/dashboard/tasks" className="text-link">All</Link></div>
            {tasks.length ? <ul className="list">{tasks.map((t) => <li key={t.id}><span>{t.title}</span>{t.dueAt && <span className={`badge ${t.dueAt < now ? "badge-danger" : ""}`}>{formatDate(t.dueAt, { day: "numeric", month: "short" })}</span>}</li>)}</ul> : <div className="card-body muted small">No open tasks.</div>}
          </section>
          <section className="card">
            <div className="card-header"><h3>Quotations awaiting reply</h3><Link href="/dashboard/quotations?status=SENT" className="text-link">All</Link></div>
            {awaitingQuotes.length ? <ul className="list">{awaitingQuotes.map((q) => {
              const days = Math.floor((now.getTime() - q.issueDate.getTime()) / 86_400_000);
              return <li key={q.id}><Link className="row-link" href={`/dashboard/quotations/${q.id}`}><strong style={{ fontWeight: 500 }}>{q.customerName ?? q.number}</strong><span className="cell-sub">{formatMoney(q.total, q.currency)}</span></Link><span className={`badge ${days >= 7 ? "badge-warning" : ""}`}>{days === 0 ? "sent today" : `${days}d ago`}</span></li>;
            })}</ul> : <div className="card-body muted small">No quotations waiting for a customer&apos;s answer.</div>}
          </section>
          <section className="card">
            <div className="card-header"><h3>Follow-ups due</h3><Link href="/dashboard/leads?due=week" className="text-link">Leads</Link></div>
            {followUps.length ? <ul className="list">{followUps.map((l) => <li key={l.id}><Link className="row-link" href={`/dashboard/leads/${l.id}`}><strong style={{ fontWeight: 500 }}>{l.name}</strong></Link><span className={`badge ${l.followUpAt && l.followUpAt < now ? "badge-danger" : "badge-warning"}`}>{formatDate(l.followUpAt, { day: "numeric", month: "short" })}</span></li>)}</ul> : <div className="card-body muted small">No follow-ups in the next 3 days.</div>}
          </section>
          <section className="card">
            <div className="card-header"><h3>Low stock</h3><Link href="/dashboard/products?stock=low" className="text-link">Products</Link></div>
            {lowStock.length ? <ul className="list">{lowStock.map((p) => <li key={p.id}><span>{p.name}</span><StatusBadge status="OVERDUE" label={`${Number(p.stockQuantity)} left`} /></li>)}</ul> : <div className="card-body muted small">No items below their alert level.</div>}
          </section>
          {finance.pendingExpenses > 0 && can(ctx.role, "expenses.approve") && (
            <Link href="/dashboard/expenses?status=PENDING" className="alert alert-info" style={{ textDecoration: "none" }}>{finance.pendingExpenses} expense{finance.pendingExpenses === 1 ? "" : "s"} waiting for approval →</Link>
          )}
        </aside>
      </div>
    </>
  );
}
