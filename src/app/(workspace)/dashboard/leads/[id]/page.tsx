import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getStages } from "@/lib/services/leads";
import { memberOptions } from "@/lib/services/members";
import { withAuthors } from "@/lib/services/activity";
import { formatDate, formatMoney, relativeTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { LeadFormButton } from "@/components/crm/lead-form";
import { NoteComposer } from "@/components/crm/note-composer";
import { StageSelect } from "@/components/crm/stage-select";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageWorkspace();
  const { id } = await params;
  const lead = await db.lead.findFirst({ where: { id, workspaceId: ctx.workspaceId }, include: { stage: true } });
  if (!lead) notFound();
  const [stages, members, activities, customer] = await Promise.all([
    getStages(ctx.workspaceId),
    memberOptions(ctx.workspaceId),
    db.activity.findMany({ where: { workspaceId: ctx.workspaceId, leadId: id }, orderBy: { createdAt: "desc" }, take: 100 }).then(withAuthors),
    lead.convertedCustomerId ? db.customer.findFirst({ where: { id: lead.convertedCustomerId, workspaceId: ctx.workspaceId }, select: { id: true, name: true } }) : null,
  ]);
  const assignee = members.find((m) => m.id === lead.assignedToId);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Leads", href: "/dashboard/leads" }, { label: lead.name }]}
        title={lead.name}
        description={<>{lead.company ? `${lead.company} · ` : ""}Created {formatDate(lead.createdAt)} <StatusBadge status={lead.status} /></>}
        actions={<>
          <StageSelect leadId={lead.id} stageId={lead.stageId} stages={stages.map((s) => ({ id: s.id, name: s.name }))} />
          <LeadFormButton className="btn" label="Edit" stages={stages} members={members} currency={ctx.workspace.currency}
            initial={{ ...lead, value: lead.value ? Number(lead.value) : null, followUpAt: lead.followUpAt?.toISOString() ?? null }} />
          {customer ? <Link className="btn btn-primary" href={`/dashboard/customers/${customer.id}`}>Open customer</Link>
            : <ActionButton url={`/api/crm/leads/${lead.id}/convert`} className="btn btn-primary" success="Lead converted to a customer." redirectTo={(d) => `/dashboard/customers/${(d as { customer: { id: string } }).customer.id}`}>Convert to customer</ActionButton>}
          {can(ctx.role, "pipeline.manage") && <ActionButton url={`/api/crm/leads/${lead.id}`} method="DELETE" className="btn btn-danger" confirm="Delete this lead permanently? Consider moving it to Lost instead." redirectTo="/dashboard/leads" success="Lead deleted.">Delete</ActionButton>}
        </>}
      />
      <div className="layout-main-aside">
        <div className="stack">
          <section className="card"><div className="card-body">
            <NoteComposer url={`/api/crm/leads/${lead.id}/notes`} modes={[{ value: "NOTE", label: "Note" }, { value: "CALL", label: "Call" }, { value: "MEETING", label: "Meeting" }, { value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }]} placeholder="Record a note, call or meeting…" />
          </div></section>
          <section className="card">
            <div className="card-header"><h2>Activity</h2></div>
            {activities.length ? (
              <ul className="timeline" style={{ padding: "0 18px" }}>
                {activities.map((a) => <li key={a.id}><span className={`tl-dot${["NOTE", "CALL", "MEETING", "EMAIL", "WHATSAPP"].includes(a.type) ? " note" : ""}`} /><div><p>{a.body}</p><small>{a.type.toLowerCase()} · {a.authorName} · {relativeTime(a.createdAt)}</small></div></li>)}
              </ul>
            ) : <div className="card-body muted small">No activity yet.</div>}
          </section>
        </div>
        <aside className="card">
          <div className="card-header"><h3>Lead details</h3></div>
          <div className="card-body">
            <dl className="dl">
              <div><dt>Stage</dt><dd>{lead.stage?.name ?? "—"}</dd></div>
              <div><dt>Value</dt><dd>{lead.value ? formatMoney(lead.value, lead.currency ?? ctx.workspace.currency) : "—"}</dd></div>
              <div><dt>Priority</dt><dd><StatusBadge status={lead.priority} /></dd></div>
              <div><dt>Source</dt><dd>{lead.source ?? "—"}</dd></div>
              <div><dt>Assigned to</dt><dd>{assignee?.name ?? "Unassigned"}</dd></div>
              <div><dt>Follow up</dt><dd>{lead.followUpAt ? formatDate(lead.followUpAt) : "—"}</dd></div>
              <div><dt>Email</dt><dd>{lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : "—"}</dd></div>
              <div><dt>Phone</dt><dd>{lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : "—"}</dd></div>
              {customer && <div><dt>Customer</dt><dd><Link href={`/dashboard/customers/${customer.id}`}>{customer.name}</Link></dd></div>}
              {lead.notes && <div><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{lead.notes}</dd></div>}
            </dl>
          </div>
        </aside>
      </div>
    </>
  );
}
