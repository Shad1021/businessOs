
import { db } from "@/lib/db/prisma";
import { getSession } from "./session";

/**
 * API-safe authentication and workspace resolver.
 *
 * Unlike requireWorkspace(), this helper does not redirect.
 * It returns an authentication result that API routes can
 * convert into JSON responses.
 */
export async function getApiWorkspace() {
  const session = await getSession();

  if (!session) {
    return {
      ok: false as const,
      status: 401,
      error: "Authentication required. Please log in.",
    };
  }

  const membership = await db.workspaceMember.findFirst({
    where: {
      userId: session.userId,
    },
    select: {
      workspaceId: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  if (!membership) {
    return {
      ok: false as const,
      status: 403,
      error: "No workspace found. Please complete onboarding.",
    };
  }

  return {
    ok: true as const,
    workspaceId: membership.workspaceId,
    userId: session.userId,
  };
}
