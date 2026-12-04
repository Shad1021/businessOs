import { requirePageWorkspace } from "@/lib/auth/context";
import { financialSummary, monthlySeries, periodRange, pick } from "@/lib/services/analytics";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { ColumnChart } from "@/components/charts";

export const metadata = { title: "Finance" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace("finance.view");
  const sp = await searchParams;
  const range = periodRange(sp.period, sp.from, sp.to);
  const cur = ctx.workspace.currency;
  const [summary, series] = await Promise.all([financialSummary(ctx.workspaceId, range.from, range.to), monthlySeries(ctx.workspaceId, cur, 12)]);
  const collected = pick(summary.collected, cur);
  const expenses = pick(summary.expenses, cur);
  const net = collected - expenses;
  const others = [...new Set([...summary.invoiced, ...summary.collected, ...summary.expenses, ...summary.outstanding].map((m) => m.currency))].filter((c) => c !== cur);
  const overdue = summary.overdue.find((o) => o.currency === cur);

  return (
    <>
      <PageHeader title="Financial overview" description={`${range.label}: ${formatDate(range.from)} – ${formatDate(new Date(range.to.getTime() - 1))}. Figures in ${cur}.`} actions={<PeriodPicker period={range.period} from={sp.from} to={sp.to} />} />
      <section className="metrics">
        <div className="metric"><div className="metric-label">Invoiced (revenue billed)</div><div className="metric-value">{formatMoney(pick(summary.invoiced, cur), cur)}</div><div className="metric-note">Invoices issued in the period</div></div>
        <div className="metric"><div className="metric-label">Payments collected</div><div className="metric-value">{formatMoney(collected, cur)}</div><div className="metric-note">Payments recorded in the period</div></div>
        <div className="metric"><div className="metric-label">Approved expenses</div><div className="metric-value">{formatMoney(expenses, cur)}</div><div className="metric-note">{summary.pendingExpenses} pending approval (not included)</div></div>
        <div className="metric"><div className="metric-label">Net operating cash</div><div className="metric-value" style={{ color: net < 0 ? "var(--danger)" : undefined }}>{formatMoney(net, cur)}</div><div className="metric-note">Collected minus approved expenses</div></div>
      </section>
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <section className="card"><div className="card-body">
          <div className="metric-label">Outstanding customer balances (today)</div>
          <div className="metric-value">{formatMoney(pick(summary.outstanding, cur), cur)}</div>
          <div className="metric-note">Unpaid balance on all issued invoices</div>
        </div></section>
        <section className="card"><div className="card-body">
          <div className="metric-label">Overdue (today)</div>
          <div className="metric-value" style={{ color: overdue?.amount ? "var(--danger)" : undefined }}>{formatMoney(overdue?.amount ?? 0, cur)}</div>
          <div className="metric-note">{overdue?.count ?? 0} invoices past their due date</div>
        </div></section>
      </div>
      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-header"><div><h2>Collected vs expenses</h2><p>Last 12 months, {cur}</p></div></div>
        <div className="card-body"><ColumnChart currency={cur} data={series.map((s) => ({ label: s.label, a: s.collected, b: s.expenses }))} aLabel="Collected" bLabel="Expenses" /></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Month</th><th className="num">Invoiced</th><th className="num">Collected</th><th className="num">Expenses</th><th className="num">Net</th></tr></thead>
          <tbody>{[...series].reverse().map((s) => (
            <tr key={s.label + s.month.getFullYear()}><td>{s.month.toLocaleString("en-GB", { month: "long", year: "numeric" })}</td><td className="num">{formatMoney(s.invoiced, cur)}</td><td className="num">{formatMoney(s.collected, cur)}</td><td className="num">{formatMoney(s.expenses, cur)}</td><td className="num">{formatMoney(s.collected - s.expenses, cur)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
      {others.length > 0 && <div className="alert alert-info" style={{ marginBottom: 16 }}>You also have records in {others.join(", ")}. Totals above include only {cur}; amounts are never converted automatically.</div>}
      <p className="small subtle">Business OS shows recorded figures to help you run your business. It is not audited accounting software; consult an accountant for statutory reporting and tax filing.</p>
    </>
  );
}
