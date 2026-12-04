import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { parseJson, workspaceRoute } from "@/lib/http/api";

export const GET = workspaceRoute(null, async ({ ctx }) => {
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.notification.count({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId, readAt: null } }),
  ]);
  return { items, unread };
});

/** POST { ids?: string[] } marks the given (or all) notifications as read. */
export const POST = workspaceRoute(null, async ({ request, ctx }) => {
  const { ids } = await parseJson(request, z.object({ ids: z.array(z.string().max(40)).max(100).optional() }));
  const r = await db.notification.updateMany({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
  return { updated: r.count };
});
