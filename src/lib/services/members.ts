import { db } from "@/lib/db/prisma";

export async function memberOptions(workspaceId: string) {
  const members = await db.workspaceMember.findMany({ where: { workspaceId }, select: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } });
  return members.map((m) => ({ id: m.user.id, name: m.user.name }));
}
