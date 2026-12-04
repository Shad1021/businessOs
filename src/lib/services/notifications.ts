import type { WorkspaceRole } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";

type NotificationInput = { type: string; title: string; body?: string; link?: string; email?: boolean };

/** Creates an in-app notification for one member, optionally emailing them too. */
export async function notifyUser(workspaceId: string, userId: string, input: NotificationInput) {
  const member = await db.workspaceMember.findFirst({ where: { workspaceId, userId }, include: { user: { select: { email: true } } } });
  if (!member) return;
  await db.notification.create({
    data: { workspaceId, userId, type: input.type, title: input.title.slice(0, 200), body: input.body?.slice(0, 1000), link: input.link },
  });
  if (input.email) {
    await queueEmail({
      to: member.user.email,
      workspaceId,
      template: `notification:${input.type}`,
      content: templates.notification({ title: input.title, body: input.body ?? input.title, url: input.link ? appUrl(input.link) : undefined }),
    });
  }
}

export async function notifyRoles(workspaceId: string, roles: WorkspaceRole[], input: NotificationInput) {
  const members = await db.workspaceMember.findMany({ where: { workspaceId, role: { in: roles } }, select: { userId: true } });
  for (const m of members) await notifyUser(workspaceId, m.userId, input);
}
