import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { TRIGGERS } from "@/lib/automation/events";
import { ACTION_LABELS, ACTIONS_FOR_TRIGGER } from "@/lib/automation/engine";
import { memberOptions } from "@/lib/services/members";
import { formatDateTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { RuleBuilder, type BuilderMeta } from "@/components/automations/rule-builder";

export const metadata = { title: "Automations" };

const FIELDS: Record<string, string[]> = {
  "customer.created": ["name", "email"], "lead.created": ["name", "source", "value"], "lead.stage_changed": ["name", "stage", "status"],
  "quotation.accepted": ["number", "total"], "invoice.issued": ["number", "total", "currency"], "invoice.overdue": ["number", "balance", "currency"],
  "payment.recorded": ["receiptNumber", "amount", "currency"], "product.low_stock": ["name", "stockQuantity", "threshold"], "conversation.message_received": ["channel", "preview"],
};

type LogEntry = { action: number; type: string; status: string; message: string };

export default async function AutomationsPage() {
  const ctx = await requirePageWorkspace("automations.manage");
  const [rules, runs, members] = await Promise.all([
    db.automationRule.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "asc" } }),
    db.automationRun.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { startedAt: "desc" }, take: 50, include: { rule: { select: { name: true } } } }),
    memberOptions(ctx.workspaceId),
  ]);
  const meta: BuilderMeta = { triggers: TRIGGERS, actionsFor: ACTIONS_FOR_TRIGGER, actionLabels: ACTION_LABELS, fields: FIELDS, members };
  return (
    <>
      <PageHeader title="Automations" description="Automate routine follow-ups. Rules run in the background and every run is logged." actions={<RuleBuilder meta={meta} label="New automation" />} />
      <div className="stack">
        <section className="card">
          <div className="card-header"><h2>Rules</h2></div>
          {rules.length === 0 ? <EmptyState title="No automations yet" action={<RuleBuilder meta={meta} label="Create from a recipe" />}>Start with a recipe such as assigning new leads, chasing overdue invoices or low-stock alerts.</EmptyState> : (
            <ul className="list">{rules.map((r) => (
              <li key={r.id}>
                <div><strong>{r.name}</strong><div className="small muted">When {TRIGGERS[r.trigger as keyof typeof TRIGGERS]?.toLowerCase() ?? r.trigger} → {(r.actions as { type: keyof typeof ACTION_LABELS }[]).map((a) => ACTION_LABELS[a.type]?.toLowerCase()).join(", then ")}</div></div>
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <StatusBadge status={r.enabled ? "ACTIVE" : "ARCHIVED"} label={r.enabled ? "On" : "Off"} />
                  <ActionButton url={`/api/automations/${r.id}`} method="PATCH" body={{ enabled: !r.enabled }} className="btn btn-sm btn-ghost" success={r.enabled ? "Automation paused." : "Automation enabled."}>{r.enabled ? "Pause" : "Enable"}</ActionButton>
                  <RuleBuilder meta={meta} id={r.id} label="Edit" initial={{ name: r.name, trigger: r.trigger, conditions: r.conditions as never, actions: r.actions as never }} />
                  <ActionButton url={`/api/automations/${r.id}`} method="DELETE" className="btn btn-sm btn-ghost" confirm={`Delete “${r.name}”?`} success="Automation deleted.">Delete</ActionButton>
                </div>
              </li>
            ))}</ul>
          )}
        </section>
        <section className="card">
          <div className="card-header"><div><h2>Recent runs</h2><p>Failed runs retry automatically up to 3 times; completed steps are never repeated.</p></div></div>
          {runs.length === 0 ? <div className="card-body small muted">No runs yet.</div> : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>When</th><th>Rule</th><th>Status</th><th>Details</th><th /></tr></thead>
              <tbody>{runs.map((run) => (
                <tr key={run.id}>
                  <td className="nowrap muted">{formatDateTime(run.startedAt)}</td>
                  <td>{run.rule.name}</td>
                  <td><StatusBadge status={run.status} /></td>
                  <td className="small">{run.error ? <span style={{ color: "var(--danger)" }}>{run.error}</span> : (run.log as LogEntry[]).map((l) => `${l.status === "skipped" ? "Skipped" : "✓"} ${l.message}`).join(" · ")}{run.attempts > 1 && <span className="subtle"> · attempt {run.attempts}</span>}</td>
                  <td>{run.status === "FAILED" && <ActionButton url={`/api/automations/runs/${run.id}/retry`} className="btn btn-sm" success="Retried.">Retry</ActionButton>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </div>
    </>
  );
}
