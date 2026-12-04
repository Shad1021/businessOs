import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/db/prisma";

type Client = PrismaClient | Prisma.TransactionClient;

/** Writes an audit entry using the existing `entity` JSON-string convention. */
export async function audit(
  input: { workspaceId: string; userId?: string | null; action: string; type?: string; id?: string; details?: Record<string, unknown> },
  client: Client = db,
) {
  await client.auditLog.create({
    data: {
      workspaceId: input.workspaceId,
      userId: input.userId ?? null,
      action: input.action,
      entity: input.type ? JSON.stringify({ type: input.type, id: input.id, ...(input.details ? { details: input.details } : {}) }) : null,
    },
  });
}
