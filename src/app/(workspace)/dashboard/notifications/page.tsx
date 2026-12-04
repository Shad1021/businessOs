import Link from "next/link";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { relativeTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { ActionButton } from "@/components/ui/action-button";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await requirePageWorkspace();
  const items = await db.notification.findMany({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = items.filter((i) => !i.readAt).length;
  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You're all caught up."} actions={unread ? <ActionButton url="/api/notifications" body={{}} success="Marked as read.">Mark all as read</ActionButton> : undefined} />
      <section className="card">
        {items.length === 0 ? <EmptyState title="No notifications">Assignments, approvals, low stock alerts and customer responses will appear here.</EmptyState> : (
          <ul className="list">{items.map((n) => (
            <li key={n.id} style={{ alignItems: "flex-start", background: n.readAt ? undefined : "var(--accent-soft)" }}>
              <div>
                <strong style={{ fontWeight: n.readAt ? 500 : 650 }}>{n.link ? <Link href={n.link} className="row-link">{n.title}</Link> : n.title}</strong>
                {n.body && <div className="small muted">{n.body}</div>}
              </div>
              <span className="small subtle nowrap">{relativeTime(n.createdAt)}</span>
            </li>
          ))}</ul>
        )}
      </section>
    </>
  );
}
