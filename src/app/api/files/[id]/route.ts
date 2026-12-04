import { db } from "@/lib/db/prisma";
import { workspaceRoute } from "@/lib/http/api";
import { deleteFile, getFileOrThrow } from "@/lib/files/service";
import { enqueueJob } from "@/lib/jobs/queue";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params }) => {
  const file = await getFileOrThrow(ctx.workspaceId, params.id);
  const chunks = await db.documentChunk.count({ where: { fileId: file.id } });
  const { storageKey: _key, ...safe } = file;
  void _key;
  return { ...safe, chunks };
});

export const DELETE = workspaceRoute("files.delete", async ({ ctx, params }) => {
  await deleteFile(ctx, params.id);
  return { deleted: true };
});

/** POST re-runs extraction (e.g. after configuring an AI provider for OCR). */
export const POST = workspaceRoute("files.write", async ({ ctx, params }) => {
  const file = await getFileOrThrow(ctx.workspaceId, params.id);
  await db.storedFile.update({ where: { id: file.id }, data: { extractionStatus: "PENDING", extractionError: null } });
  await enqueueJob("document.extract", { fileId: file.id }, { workspaceId: ctx.workspaceId, maxAttempts: 3 });
  return { queued: true };
});
