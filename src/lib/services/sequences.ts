import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

/** Atomically allocates the next number in a per-workspace, per-key sequence (gap-free under concurrency). */
export async function nextSequenceValue(tx: Prisma.TransactionClient, workspaceId: string, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "DocumentSequence" (id, "workspaceId", key, "nextValue")
    VALUES (${randomUUID()}, ${workspaceId}, ${key}, 2)
    ON CONFLICT ("workspaceId", key) DO UPDATE SET "nextValue" = "DocumentSequence"."nextValue" + 1
    RETURNING ("nextValue" - 1) AS value`;
  return Number(rows[0].value);
}

export async function nextDocumentNumber(tx: Prisma.TransactionClient, workspaceId: string, kind: "QUOTATION" | "INVOICE" | "RECEIPT", prefix: string) {
  const year = new Date().getFullYear();
  const value = await nextSequenceValue(tx, workspaceId, `${kind}:${year}`);
  return `${prefix}-${year}-${String(value).padStart(4, "0")}`;
}
