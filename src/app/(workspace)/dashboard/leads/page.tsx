import Link from "next/link";
import { Search } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { getStages, leadListSchema, listLeads } from "@/lib/services/leads";
import { memberOptions } from "@/lib/services/members";
import { formatDate, formatMoney } from "@/lib/format";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { StatusBadge } from "@/components/ui/status-badge";
import { LeadFormButton } from "@/components/crm/lead-form";
import { PipelineBoard } from "@/components/crm/pipeline-board";

export const metadata = { title: "Leads & pipeline" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "board";
  const [stages, members] = await Promise.all([getStages(ctx.workspaceId), memberOptions(ctx.workspaceId)]);
  const q = leadListSchema.parse({ ...sp, limit: view === "board" ? 200 : 25, status: sp.status ?? (view === "board" ? "all" : "open") });
  const { leads, pagination } = await listLeads(ctx.workspaceId, q);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const total = await db.lead.count({ where: { workspaceId: ctx.workspaceId } });
  const visibleStages = view === "board" && !sp.status ? stages.filter((s) => s.status !== "LOST") : stages;

  return (
    <>
      <PageHeader
        title="Leads & pipeline"
        description="Track opportunities from first contact to won business."
        actions={<>
          <div className="segmented" role="tablist" aria-label="View">
            <Link href="/dashboard/leads" className={view === "board" ? "active" : ""}>Board</Link>
            <Link href="/dashboard/leads?view=list" className={view === "list" ? "active" : ""}>List</Link>
          </div>
          <LeadFormButton stages={stages} members={members} currency={ctx.workspace.currency} />
        </>}
      />
      {total === 0 ? (
        <section className="card"><EmptyState title="No leads yet" action={<LeadFormButton stages={stages} members={members} currency={ctx.workspace.currency} label="Create your first lead" />}>Add sales opportunities to see them move through your pipeline. Stages can be changed in Settings → Pipeline.</EmptyState></section>
      ) : view === "board" ? (
        <>
          <FilterForm className="filters card" >
            <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Search leads" aria-label="Search leads" /></label>
            <select name="assignedToId" className="select" defaultValue={q.assignedToId ?? ""} aria-label="Assignee"><option value="">Everyone</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            <select name="priority" className="select" defaultValue={q.priority ?? ""} aria-label="Priority"><option value="">Any priority</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option></select>
            <span className="small subtle">Lost leads are hidden on the board. Drag cards between stages.</span>
          </FilterForm>
          <div style={{ marginTop: 16 }}>
            <PipelineBoard stages={visibleStages.map((s) => ({ id: s.id, name: s.name, status: s.status }))} currency={ctx.workspace.currency}
              leads={leads.map((l) => ({ id: l.id, name: l.name, company: l.company, value: l.value ? Number(l.value) : null, currency: l.currency, priority: l.priority, followUpAt: l.followUpAt?.toISOString() ?? null, stageId: l.stageId }))} />
          </div>
        </>
      ) : (
        <section className="card">
          <FilterForm>
            <input type="hidden" name="view" value="list" />
            <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Search leads" aria-label="Search leads" /></label>
            <select name="status" className="select" defaultValue={q.status} aria-label="Status"><option value="open">Open</option><option value="won">Won</option><option value="lost">Lost</option><option value="all">All</option></select>
            <select name="stageId" className="select" defaultValue={q.stageId ?? ""} aria-label="Stage"><option value="">All stages</option>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select name="due" className="select" defaultValue={q.due ?? ""} aria-label="Follow-up"><option value="">Any follow-up</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="week">Due this week</option></select>
            <select name="assignedToId" className="select" defaultValue={q.assignedToId ?? ""} aria-label="Assignee"><option value="">Everyone</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          </FilterForm>
          {leads.length ? (
            <div className="table-wrap"><table className="table"><thead><tr><th>Lead</th><th>Stage</th><th>Priority</th><th>Source</th><th>Assigned</th><th>Follow up</th><th className="num">Value</th></tr></thead><tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td><Link className="row-link" href={`/dashboard/leads/${l.id}`}><strong>{l.name}</strong></Link><span className="cell-sub">{l.company ?? l.email ?? ""}</span></td>
                  <td>{l.stage?.name ?? "—"}</td>
                  <td><StatusBadge status={l.priority} /></td>
                  <td className="muted">{l.source ?? "—"}</td>
                  <td className="muted">{l.assignedToId ? memberName.get(l.assignedToId) ?? "—" : "—"}</td>
                  <td className="nowrap">{l.followUpAt ? <span className={l.followUpAt < new Date() && !["WON", "LOST"].includes(l.status) ? "badge badge-danger" : ""}>{formatDate(l.followUpAt)}</span> : "—"}</td>
                  <td className="num">{l.value ? formatMoney(l.value, l.currency ?? ctx.workspace.currency) : "—"}</td>
                </tr>
              ))}
            </tbody></table></div>
          ) : <EmptyState title="No matching leads">Try different filters.</EmptyState>}
          <Pagination {...pagination} basePath="/dashboard/leads" params={sp} noun="leads" />
        </section>
      )}
    </>
  );
}
