import { redirect } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { getSession } from "./session";

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Tenant identity is derived only from the signed-in user's database membership. */
export async function requireWorkspace() {
  const session = await requireUser();
  const membership = await db.workspaceMember.findFirst({
    where: { userId: session.userId },
    select: { workspaceId: true },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) redirect("/onboarding");
  return { workspaceId: membership.workspaceId, userId: session.userId };
}
