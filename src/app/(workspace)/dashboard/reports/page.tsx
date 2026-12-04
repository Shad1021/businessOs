import { Download } from "lucide-react";
import { requirePageWorkspace } from "@/lib/auth/context";
import { pick } from "@/lib/services/analytics";
import { buildReport, describeRange } from "@/lib/services/reports";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { BarList, ColumnChart } from "@/components/charts";

export const metadata = { title: "Reports" };

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="small muted" style={{ margin: 0 }}>{children}</p>;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace("reports.view");
  const sp = await searchParams;
  const r = await buildReport(ctx.workspaceId, ctx.workspace.currency, sp);
  const c = r.currency;
  const qs = new URLSearchParams(Object.entries({ period: r.range.period, from: sp.from, to: sp.to }).filter(([, v]) => v) as [string, string][]).toString();
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  const invoiced = pick(r.finance.invoiced, c), collected = pick(r.finance.collected, c), expenses = pick(r.finance.expenses, c);
  return (
    <>
      <PageHeader title="Reports" description={`${r.range.label}: ${describeRange(r.range.from, r.range.to)} · ${c}`} actions={<><PeriodPicker period={r.range.period} from={sp.from} to={sp.to} /><a className="btn" href={`/api/reports/pdf?${qs}`}><Download size={14} /> PDF report</a></>} />
      <section className="metrics">
        <div className="metric"><div className="metric-label">Invoiced</div><div className="metric-value">{formatMoney(invoiced, c)}</div><div className="metric-note">Issued invoices</div></div>
        <div className="metric"><div className="metric-label">Collected</div><div className="metric-value">{formatMoney(collected, c)}</div><div className="metric-note">Recorded payments</div></div>
        <div className="metric"><div className="metric-label">Win rate</div><div className="metric-value">{pct(r.sales.winRate)}</div><div className="metric-note">{r.sales.won} won · {r.sales.lost} lost</div></div>
        <div className="metric"><div className="metric-label">New customers</div><div className="metric-value">{r.sales.newCustomers}</div><div className="metric-note">{r.sales.leadsCreated} new leads</div></div>
      </section>
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <section className="card"><div className="card-header"><div><h2>Revenue trend</h2><p>Invoiced vs collected, last 12 months</p></div></div><div className="card-body">{r.series.some((s) => s.invoiced || s.collected) ? <ColumnChart currency={c} data={r.series.map((s) => ({ label: s.label, a: s.invoiced, b: s.collected }))} aLabel="Invoiced" bLabel="Collected" /> : <Empty>No invoices or payments yet.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Customer acquisition</h2><p>New customers per month</p></div></div><div className="card-body">{r.series.some((s) => s.newCustomers) ? <ColumnChart data={r.series.map((s) => ({ label: s.label, a: s.newCustomers }))} aLabel="New customers" /> : <Empty>No customers added in the last 12 months.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Pipeline by stage</h2><p>Current open value</p></div></div><div className="card-body">{r.sales.byStage.some((s) => s.count) ? <BarList items={r.sales.byStage.map((s) => ({ label: s.name, value: s.value, note: `(${s.count})` }))} currency={c} /> : <Empty>No leads in the pipeline.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Leads by source</h2><p>Created in period</p></div></div><div className="card-body">{r.sales.bySource.length ? <BarList items={r.sales.bySource.map((s) => ({ label: s.source, value: s.count, note: `${s.won} won` }))} /> : <Empty>No leads created in this period.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Top products & services</h2><p>By invoiced revenue</p></div></div><div className="card-body">{r.products.length ? <BarList items={r.products.map((p) => ({ label: p.name, value: p.revenue }))} currency={c} /> : <Empty>No invoiced items in this period.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Expenses by category</h2><p>Approved, total {formatMoney(expenses, c)}</p></div></div><div className="card-body">{r.expenses.length ? <BarList items={r.expenses.map((e) => ({ label: e.name, value: e.amount }))} currency={c} ink /> : <Empty>No approved expenses in this period.</Empty>}</div></section>
        <section className="card"><div className="card-header"><div><h2>Invoice status</h2><p>Invoices issued in period</p></div></div>
          {r.invoices.filter((i) => i.currency === c).length ? <div className="table-wrap"><table className="table"><thead><tr><th>Status</th><th className="num">Count</th><th className="num">Total</th><th className="num">Paid</th></tr></thead><tbody>{r.invoices.filter((i) => i.currency === c).map((i) => <tr key={i.status}><td>{i.status.replace(/_/g, " ").toLowerCase()}</td><td className="num">{i.count}</td><td className="num">{formatMoney(i.total, c)}</td><td className="num">{formatMoney(i.paid, c)}</td></tr>)}</tbody></table></div> : <div className="card-body"><Empty>No invoices issued in this period.</Empty></div>}
        </section>
        <section className="card"><div className="card-header"><div><h2>Top customers</h2><p>By payments received</p></div></div><div className="card-body">{r.customers.length ? <BarList items={r.customers.map((x) => ({ label: x.name, value: x.amount }))} currency={c} /> : <Empty>No payments recorded in this period.</Empty>}</div></section>
      </div>
      <section className="card">
        <div className="card-header"><div><h2>Export records (CSV)</h2><p>For the selected period. Opens in Excel or Google Sheets.</p></div></div>
        <div className="card-body row">{["invoices", "quotations", "payments", "expenses", "customers", "leads"].map((k) => <a key={k} className="btn btn-sm" href={`/api/reports/export?kind=${k}&${qs}`}><Download size={13} /> {k.charAt(0).toUpperCase() + k.slice(1)}</a>)}</div>
      </section>
    </>
  );
}
