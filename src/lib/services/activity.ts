import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";

type Client = Prisma.TransactionClient | typeof db;

export async function logActivity(
  input: { workspaceId: string; userId?: string | null; customerId?: string | null; leadId?: string | null; type: string; body: string },
  client: Client = db,
) {
  return client.activity.create({
    data: {
      workspaceId: input.workspaceId,
      userId: input.userId ?? null,
      customerId: input.customerId ?? null,
      leadId: input.leadId ?? null,
      type: input.type,
      body: input.body.slice(0, 5000),
    },
  });
}

/** Attaches author names to activities without N+1 queries. */
export async function withAuthors<T extends { userId: string | null }>(items: T[]) {
  const ids = [...new Set(items.map((i) => i.userId).filter(Boolean))] as string[];
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name]));
  return items.map((i) => ({ ...i, authorName: i.userId ? names.get(i.userId) ?? "Former member" : "System" }));
}
