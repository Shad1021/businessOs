import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { emailProvider } from "@/lib/email/send";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata = { title: "Email log" };

export default async function EmailLogPage() {
  const ctx = await requirePageWorkspace("workspace.manage");
  const emails = await db.emailMessage.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, to: true, subject: true, status: true, attempts: true, lastError: true, createdAt: true, sentAt: true } });
  const provider = emailProvider();
  return (
    <div className="stack">
      {!provider && <div className="alert alert-warning">No email provider is configured, so emails are recorded here but <strong>not delivered</strong>. Set EMAIL_PROVIDER and its credentials (see docs/DEPLOYMENT.md).</div>}
      <section className="card">
        <div className="card-header"><div><h2>Emails sent from this workspace</h2><p>Provider: {provider ?? "not configured"}. Failed sends are retried automatically.</p></div></div>
        {emails.length === 0 ? <EmptyState title="No emails yet">Invoices, receipts, invitations and notifications you send appear here.</EmptyState> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>To</th><th>Subject</th><th>Status</th><th>Created</th><th>Details</th></tr></thead>
            <tbody>{emails.map((e) => (
              <tr key={e.id}><td>{e.to}</td><td>{e.subject}</td><td><StatusBadge status={e.status} /></td><td className="muted nowrap">{formatDateTime(e.createdAt)}</td><td className="small muted">{e.status === "SENT" ? `Delivered to provider ${formatDateTime(e.sentAt)}` : e.lastError ?? (e.attempts ? `${e.attempts} attempt(s)` : "Queued")}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
