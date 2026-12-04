import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can, canManageRole, ROLE_LABELS } from "@/lib/auth/permissions";
import { listMembers } from "@/lib/services/workspace";
import { formatDate } from "@/lib/format";
import { ActionButton } from "@/components/ui/action-button";
import { InviteForm, RoleSelect } from "@/components/settings/members";

export const metadata = { title: "Team" };

const ALL_ROLES = ["OWNER", "ADMIN", "MANAGER", "STAFF"] as const;

export default async function MembersPage() {
  const ctx = await requirePageWorkspace();
  const manage = can(ctx.role, "members.manage");
  const [members, invitations] = await Promise.all([
    listMembers(ctx.workspaceId),
    manage ? db.workspaceInvitation.findMany({ where: { workspaceId: ctx.workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }) : [],
  ]);
  const assignable = ALL_ROLES.filter((r) => canManageRole(ctx.role, r));
  return (
    <div className="stack">
      {manage && (
        <section className="card"><div className="card-header"><div><h2>Invite a team member</h2><p>They receive an email link valid for 7 days.</p></div></div><div className="card-body"><InviteForm assignable={assignable} /></div></section>
      )}
      <section className="card">
        <div className="card-header"><div><h2>Members</h2><p>Owners and administrators manage settings and members. Managers handle finance, products and approvals. Staff work with customers, leads, documents and the inbox.</p></div></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Member</th><th>Role</th><th>Joined</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>{members.map((m) => {
            const self = m.user.id === ctx.userId;
            const manageable = manage && !self && canManageRole(ctx.role, m.role);
            return (
              <tr key={m.id}>
                <td><strong className="cell-title">{m.user.name}{self && " (you)"}</strong><span className="cell-sub">{m.user.email}</span></td>
                <td>{manageable ? <RoleSelect memberId={m.id} role={m.role} assignable={assignable} disabled={false} /> : ROLE_LABELS[m.role]}</td>
                <td className="muted">{formatDate(m.createdAt)}</td>
                <td className="muted">{m.user.lastLoginAt ? formatDate(m.user.lastLoginAt) : "—"}</td>
                <td className="num">
                  {manageable && <ActionButton url={`/api/workspace/members/${m.id}`} method="DELETE" className="btn btn-sm btn-danger" confirm={`Remove ${m.user.name} from this workspace?`} success="Member removed.">Remove</ActionButton>}
                  {self && members.length > 1 && <ActionButton url={`/api/workspace/members/${m.id}`} method="DELETE" className="btn btn-sm" confirm="Leave this workspace? You will lose access immediately." redirectTo="/dashboard" success="You left the workspace.">Leave</ActionButton>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </section>
      {manage && invitations.length > 0 && (
        <section className="card">
          <div className="card-header"><h2>Pending invitations</h2></div>
          <ul className="list">{invitations.map((i) => (
            <li key={i.id}><span>{i.email} · {ROLE_LABELS[i.role]} <span className="subtle small">expires {formatDate(i.expiresAt)}</span></span>
              <ActionButton url={`/api/workspace/invitations/${i.id}`} method="DELETE" className="btn btn-sm btn-ghost" success="Invitation revoked.">Revoke</ActionButton></li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
