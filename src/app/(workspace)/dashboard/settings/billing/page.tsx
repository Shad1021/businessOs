import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getPlans, LIMIT_LABELS, PLAN_ORDER, type LimitKey } from "@/lib/billing/plans";
import { getUsage, getWorkspacePlan } from "@/lib/billing/entitlements";
import { getBillingProvider } from "@/lib/billing/provider";
import { getSubscription } from "@/lib/billing/service";
import { formatDate, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { PlanButton } from "@/components/settings/billing";

export const metadata = { title: "Plan & billing" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const ctx = await requirePageWorkspace();
  const { payment } = await searchParams;
  const [sub, usage, effective, history] = await Promise.all([getSubscription(ctx.workspaceId), getUsage(ctx.workspaceId), getWorkspacePlan(ctx.workspaceId), db.billingPayment.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "desc" }, take: 30 })]);
  const plans = getPlans();
  const manage = can(ctx.role, "billing.manage");
  const paymentsEnabled = Boolean(getBillingProvider());
  return (
    <div className="stack">
      {payment === "success" && <div className="alert alert-success">Payment confirmed by the provider. Your plan is now active.</div>}
      {payment === "pending" && <div className="alert alert-info">We have not received confirmation from the payment provider yet. Your plan will activate automatically once the payment is confirmed.</div>}
      {payment === "failed" && <div className="alert alert-error">The payment was not successful. You have not been charged for an upgrade.</div>}
      <section className="card">
        <div className="card-header"><div><h2>{effective.name} plan</h2><p>{sub.currentPeriodEnd ? `${sub.cancelAtPeriodEnd || sub.pendingPlan ? "Changes to " + plans[sub.pendingPlan ?? "FREE"].name + " on" : "Renews on"} ${formatDate(sub.currentPeriodEnd)} (renewal requires payment)` : "No expiry"}</p></div>
          <div className="row"><StatusBadge status={sub.status} />{manage && sub.plan !== "FREE" && (sub.cancelAtPeriodEnd ? <ActionButton url="/api/billing/resume" className="btn btn-sm" success="Subscription resumed.">Keep my plan</ActionButton> : <ActionButton url="/api/billing/cancel" className="btn btn-sm btn-ghost" confirm="Cancel at the end of the current period?" success="Subscription will end at period end.">Cancel subscription</ActionButton>)}</div>
        </div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Usage</th><th className="num">Used</th><th className="num">Limit</th></tr></thead>
          <tbody>{(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => {
            const limit = effective.limits[k];
            const over = limit !== null && usage[k] >= limit;
            return <tr key={k}><td>{LIMIT_LABELS[k]}</td><td className="num" style={{ color: over ? "var(--danger)" : undefined }}>{usage[k].toLocaleString()}</td><td className="num">{limit === null ? "Unlimited" : limit.toLocaleString()}</td></tr>;
          })}</tbody>
        </table></div>
      </section>
      {!paymentsEnabled && <div className="alert alert-warning">Online subscription payments are not configured on this server (BILLING_PROVIDER). Paid upgrades are unavailable until a provider is set up; plans are never activated without a confirmed payment.</div>}
      <div className="grid-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        {PLAN_ORDER.map((code) => {
          const p = plans[code];
          return (
            <section key={code} className="card"><div className="card-body stack-sm">
              <h3 style={{ fontSize: 16 }}>{p.name}</h3>
              <div className="metric-value" style={{ fontSize: 20 }}>{p.monthlyPrice ? `${formatMoney(p.monthlyPrice, p.currency)}` : "Free"}<span className="small muted" style={{ fontWeight: 400 }}>{p.monthlyPrice ? " / month" : ""}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{p.description}</p>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{(Object.keys(LIMIT_LABELS) as LimitKey[]).slice(0, 6).map((k) => <li key={k}>{p.limits[k] === null ? "Unlimited" : p.limits[k]!.toLocaleString()} {LIMIT_LABELS[k].toLowerCase()}</li>)}{p.features.whatsapp ? <li>WhatsApp inbox</li> : <li className="muted">No WhatsApp</li>}</ul>
              <PlanButton plan={code} current={sub.plan} upgrade={PLAN_ORDER.indexOf(code) > PLAN_ORDER.indexOf(sub.plan)} paymentsEnabled={paymentsEnabled} canManage={manage} />
            </div></section>
          );
        })}
      </div>
      {!manage && <p className="small muted">Only the workspace owner can change the plan.</p>}
      <section className="card">
        <div className="card-header"><h2>Billing history</h2></div>
        {history.length === 0 ? <div className="card-body small muted">No payments yet.</div> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Plan</th><th>Provider</th><th>Status</th><th className="num">Amount</th></tr></thead>
            <tbody>{history.map((h) => <tr key={h.id}><td className="muted">{formatDate(h.createdAt)}</td><td>{plans[h.plan].name}</td><td>{h.provider}</td><td><StatusBadge status={h.status} />{h.failureReason && <div className="small subtle">{h.failureReason}</div>}</td><td className="num">{formatMoney(h.amount, h.currency)}</td></tr>)}</tbody></table></div>
        )}
      </section>
    </div>
  );
}
