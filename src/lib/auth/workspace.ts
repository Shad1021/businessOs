import { redirect } from "next/navigation";
import { getSession } from "./session";
import { requirePageWorkspace } from "./context";

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Tenant identity is derived only from the signed-in user's database membership. Pages only. */
export async function requireWorkspace() {
  const ctx = await requirePageWorkspace();
  return { workspaceId: ctx.workspaceId, userId: ctx.userId, role: ctx.role };
}
