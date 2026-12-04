import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { formatDateTime } from "@/lib/format";
import { Pagination } from "@/components/ui/page-header";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requirePageWorkspace("audit.view");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const [logs, total] = await Promise.all([
    db.auditLog.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50 }),
    db.auditLog.count({ where: { workspaceId: ctx.workspaceId } }),
  ]);
  const ids = [...new Set(logs.map((l) => l.userId).filter(Boolean))] as string[];
  const users = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const describe = (entity: string | null) => {
    if (!entity) return "";
    try { const e = JSON.parse(entity) as { type?: string; name?: string; details?: Record<string, unknown> }; return [e.type, e.name, e.details ? JSON.stringify(e.details) : ""].filter(Boolean).join(" · "); } catch { return entity; }
  };
  return (
    <section className="card">
      <div className="card-header"><div><h2>Audit log</h2><p>Security-relevant and financial actions in this workspace.</p></div></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
        <tbody>{logs.map((l) => (
          <tr key={l.id}><td className="nowrap muted">{formatDateTime(l.createdAt)}</td><td>{l.userId ? users.get(l.userId) ?? "Former member" : "System / customer"}</td><td><code className="small">{l.action}</code></td><td className="small muted" style={{ maxWidth: 420, overflowWrap: "anywhere" }}>{describe(l.entity)}</td></tr>
        ))}</tbody>
      </table></div>
      <Pagination page={page} pages={Math.ceil(total / 50)} total={total} basePath="/dashboard/settings/audit" params={{}} noun="entries" />
    </section>
  );
}
