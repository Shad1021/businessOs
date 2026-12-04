import { createHash, randomUUID } from "node:crypto";
import type { FilePurpose } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import { assertWithinLimit } from "@/lib/billing/entitlements";
import { storage } from "./storage";
import { detectFileKind, KIND_MIME, MAX_UPLOAD_BYTES, safeFileName, type FileKind } from "./validate";

const ALLOWED: Record<FilePurpose, FileKind[]> = {
  DOCUMENT: ["pdf", "png", "jpeg", "webp", "docx", "xlsx", "csv", "txt"],
  EXPENSE_RECEIPT: ["pdf", "png", "jpeg", "webp"],
  LOGO: ["png", "jpeg"],
};

export async function saveUpload(ctx: { workspaceId: string; userId: string }, file: File, purpose: FilePurpose) {
  if (!file || typeof file.arrayBuffer !== "function") throw new ApiError(400, "Choose a file to upload.");
  if (file.size === 0) throw new ApiError(400, "The file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, `Files must be smaller than ${Math.round(MAX_UPLOAD_BYTES / 1_048_576)} MB.`);
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = detectFileKind(buffer, file.name);
  if (!kind || !ALLOWED[purpose].includes(kind)) {
    throw new ApiError(415, `Unsupported file. Allowed types: ${ALLOWED[purpose].map((k) => k.toUpperCase()).join(", ")}. Macro-enabled files are not accepted.`);
  }
  await assertWithinLimit(ctx.workspaceId, "files");
  await assertWithinLimit(ctx.workspaceId, "storageMb", Math.ceil(buffer.length / 1_048_576));

  const storageKey = `${ctx.workspaceId}/${purpose.toLowerCase()}/${randomUUID()}.${kind}`;
  await storage().put(storageKey, buffer, KIND_MIME[kind]);
  const record = await db.storedFile.create({
    data: {
      workspaceId: ctx.workspaceId,
      purpose,
      name: safeFileName(file.name),
      mimeType: KIND_MIME[kind],
      size: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      storageKey,
      uploadedById: ctx.userId,
      extractionStatus: purpose === "DOCUMENT" ? "PENDING" : "UNSUPPORTED",
    },
  });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "FILE_UPLOADED", type: "StoredFile", id: record.id, details: { name: record.name, purpose } });
  return record;
}

export async function getFileOrThrow(workspaceId: string, id: string) {
  const file = await db.storedFile.findFirst({ where: { id, workspaceId } });
  if (!file) throw new ApiError(404, "File not found.");
  return file;
}

export async function readFileBytes(file: { storageKey: string }) {
  return storage().get(file.storageKey);
}

export async function deleteFile(ctx: { workspaceId: string; userId: string }, id: string) {
  const file = await getFileOrThrow(ctx.workspaceId, id);
  await db.$transaction(async (tx) => {
    await tx.storedFile.delete({ where: { id } });
    await tx.expense.updateMany({ where: { workspaceId: ctx.workspaceId, receiptFileId: id }, data: { receiptFileId: null } });
    await tx.workspace.updateMany({ where: { id: ctx.workspaceId, logoFileId: id }, data: { logoFileId: null } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "FILE_DELETED", type: "StoredFile", id, details: { name: file.name } }, tx);
  });
  await storage().remove(file.storageKey).catch((error) => console.error("Failed to remove stored object", error));
}

/** Serves a file as a download with headers that prevent it from executing in the browser. */
export function fileResponse(bytes: Buffer, file: { name: string; mimeType: string }, inline = false) {
  const disposition = `${inline ? "inline" : "attachment"}; filename="${file.name.replace(/"/g, "")}"`;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": disposition,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
