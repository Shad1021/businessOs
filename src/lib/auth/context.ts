import { cache } from "react";
import { redirect } from "next/navigation";
import type { WorkspaceRole } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { getSession, type SessionPayload } from "./session";
import { can, type Permission } from "./permissions";

export type WorkspaceContext = {
  session: SessionPayload;
  userId: string;
  workspaceId: string;
  role: WorkspaceRole;
  workspace: { id: string; name: string; currency: string; timezone: string; slug: string };
};

/**
 * Resolves the active workspace for the signed-in user. The workspace is always derived from a
 * membership row in the database — never from a client-supplied ID.
 */
export const resolveWorkspace = cache(async (): Promise<
  { ok: true; ctx: WorkspaceContext } | { ok: false; status: 401 | 403; error: string; reason: "auth" | "workspace" | "verify" }
> => {
  const session = await getSession();
  if (!session) return { ok: false, status: 401, error: "Authentication required. Please log in.", reason: "auth" };

  if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !session.emailVerified) {
    return { ok: false, status: 403, error: "Verify your email address to continue.", reason: "verify" };
  }

  const select = {
    role: true,
    workspace: { select: { id: true, name: true, currency: true, timezone: true, slug: true } },
  } as const;

  let membership = session.activeWorkspaceId
    ? await db.workspaceMember.findUnique({
        where: { userId_workspaceId: { userId: session.userId, workspaceId: session.activeWorkspaceId } },
        select,
      })
    : null;

  if (!membership) {
    membership = await db.workspaceMember.findFirst({
      where: { userId: session.userId },
      orderBy: { createdAt: "asc" },
      select,
    });
    if (membership) {
      await db.session.update({ where: { id: session.sessionId }, data: { activeWorkspaceId: membership.workspace.id } });
    }
  }

  if (!membership) return { ok: false, status: 403, error: "No workspace found. Please complete onboarding.", reason: "workspace" };

  return {
    ok: true,
    ctx: {
      session,
      userId: session.userId,
      workspaceId: membership.workspace.id,
      role: membership.role,
      workspace: membership.workspace,
    },
  };
});

/** For server components / pages: redirects instead of returning errors. */
export async function requirePageWorkspace(permission?: Permission): Promise<WorkspaceContext> {
  const result = await resolveWorkspace();
  if (!result.ok) {
    if (result.reason === "auth") redirect("/login");
    if (result.reason === "verify") redirect("/verify-email");
    redirect("/onboarding");
  }
  if (permission && !can(result.ctx.role, permission)) redirect("/dashboard?denied=1");
  return result.ctx;
}
