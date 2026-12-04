import Link from "next/link";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { memberOptions } from "@/lib/services/members";
import { formatDate } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { TaskButton } from "@/components/task-form";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string }> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const status = sp.status === "DONE" ? "DONE" : "OPEN";
  const mine = sp.mine !== "0";
  const [tasks, members] = await Promise.all([
    db.task.findMany({
      where: { workspaceId: ctx.workspaceId, status, ...(mine ? { OR: [{ assigneeId: ctx.userId }, { assigneeId: null }] } : {}) },
      orderBy: status === "OPEN" ? [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] : [{ completedAt: "desc" }],
      take: 200,
      include: { customer: { select: { id: true, name: true } }, lead: { select: { id: true, name: true } } },
    }),
    memberOptions(ctx.workspaceId),
  ]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const now = new Date();
  const link = (p: Record<string, string>) => `/dashboard/tasks?${new URLSearchParams({ status, mine: mine ? "1" : "0", ...p })}`;
  return (
    <>
      <PageHeader title="Tasks" description="Follow-ups and to-dos for you and your team." actions={<TaskButton members={members} defaultAssignee={ctx.userId} />} />
      <div className="row" style={{ marginBottom: 14 }}>
        <div className="segmented"><Link href={link({ status: "OPEN" })} className={status === "OPEN" ? "active" : ""}>Open</Link><Link href={link({ status: "DONE" })} className={status === "DONE" ? "active" : ""}>Completed</Link></div>
        <div className="segmented"><Link href={link({ mine: "1" })} className={mine ? "active" : ""}>Mine & unassigned</Link><Link href={link({ mine: "0" })} className={!mine ? "active" : ""}>Everyone</Link></div>
      </div>
      <section className="card">
        {tasks.length === 0 ? <EmptyState title={status === "OPEN" ? "Nothing to do" : "No completed tasks"}>{status === "OPEN" ? "Tasks you create, and tasks created by automations, appear here." : undefined}</EmptyState> : (
          <ul className="list">{tasks.map((t) => (
            <li key={t.id} style={{ alignItems: "flex-start" }}>
              <div>
                <strong style={{ fontWeight: 550 }}>{t.title}</strong>
                {t.description && <div className="small muted" style={{ whiteSpace: "pre-wrap" }}>{t.description}</div>}
                <div className="small subtle">
                  {t.assigneeId ? names.get(t.assigneeId) ?? "Former member" : "Unassigned"}
                  {t.customer && <> · <Link href={`/dashboard/customers/${t.customer.id}`}>{t.customer.name}</Link></>}
                  {t.lead && <> · <Link href={`/dashboard/leads/${t.lead.id}`}>{t.lead.name}</Link></>}
                  {t.documentId && <> · <Link href={`/dashboard/invoices/${t.documentId}`}>Document</Link></>}
                  {t.source !== "MANUAL" && <> · created by automation</>}
                </div>
              </div>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                {t.dueAt && <span className={`badge ${status === "OPEN" && t.dueAt < now ? "badge-danger" : ""}`}>{formatDate(t.dueAt, { day: "numeric", month: "short" })}</span>}
                {status === "OPEN"
                  ? <ActionButton url={`/api/tasks/${t.id}`} method="PATCH" body={{ status: "DONE" }} className="btn btn-sm" success="Task completed.">Done</ActionButton>
                  : <ActionButton url={`/api/tasks/${t.id}`} method="PATCH" body={{ status: "OPEN" }} className="btn btn-sm btn-ghost">Reopen</ActionButton>}
                <ActionButton url={`/api/tasks/${t.id}`} method="DELETE" className="btn btn-sm btn-ghost" confirm="Delete this task?">Delete</ActionButton>
              </div>
            </li>
          ))}</ul>
        )}
      </section>
    </>
  );
}
