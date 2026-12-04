import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can, ROLE_LABELS } from "@/lib/auth/permissions";
import AppFrame from "@/components/layout/workspace-sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { VerifyBanner } from "@/components/layout/verify-banner";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageWorkspace();
  const [memberships, inbox, notifications, tasks] = await Promise.all([
    db.workspaceMember.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "asc" }, select: { workspace: { select: { id: true, name: true } } } }),
    db.conversation.count({ where: { workspaceId: ctx.workspaceId, status: "OPEN", unreadCount: { gt: 0 } } }),
    db.notification.count({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId, readAt: null } }),
    db.task.count({ where: { workspaceId: ctx.workspaceId, status: "OPEN", assigneeId: ctx.userId } }),
  ]);
  return (
    <ToastProvider>
      <AppFrame
        workspace={{ id: ctx.workspaceId, name: ctx.workspace.name, currency: ctx.workspace.currency }}
        workspaces={memberships.map((m) => m.workspace)}
        user={{ name: ctx.session.name, email: ctx.session.email, roleLabel: ROLE_LABELS[ctx.role] }}
        permissions={{ finance: can(ctx.role, "finance.view"), reports: can(ctx.role, "reports.view"), automations: can(ctx.role, "automations.manage") }}
        counts={{ inbox, notifications, tasks }}
      >
        {!ctx.session.emailVerified && <VerifyBanner email={ctx.session.email} />}
        <main className="page-content" id="main">{children}</main>
      </AppFrame>
    </ToastProvider>
  );
}
