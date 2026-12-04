import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { saveUpload } from "@/lib/files/service";
import { enqueueJob } from "@/lib/jobs/queue";

const listSchema = z.object({
  purpose: z.enum(["DOCUMENT", "EXPENSE_RECEIPT", "LOGO"]).optional().default("DOCUMENT"),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().optional(),
});

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const q = parseQuery(request, listSchema);
  const page = Math.max(1, Math.floor(q.page || 1));
  const where: Prisma.StoredFileWhereInput = {
    workspaceId: ctx.workspaceId,
    purpose: q.purpose,
    ...(q.search ? { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { summary: { contains: q.search, mode: "insensitive" } }, { classification: { contains: q.search, mode: "insensitive" } }] } : {}),
  };
  const [files, total] = await Promise.all([
    db.storedFile.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 25, take: 25, select: { id: true, name: true, mimeType: true, size: true, extractionStatus: true, extractionError: true, classification: true, summary: true, pageCount: true, createdAt: true } }),
    db.storedFile.count({ where }),
  ]);
  return NextResponse.json({ ok: true, data: files, pagination: { page, limit: 25, total, pages: Math.ceil(total / 25) } });
});

/** multipart/form-data: file, purpose (DOCUMENT | EXPENSE_RECEIPT | LOGO). */
export const POST = workspaceRoute("files.write", async ({ request, ctx }) => {
  await rateLimit(`upload:${ctx.userId}`, 60, 3600);
  const form = await request.formData().catch(() => {
    throw new ApiError(400, "Send the file as multipart/form-data.");
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Choose a file to upload.");
  const purpose = z.enum(["DOCUMENT", "EXPENSE_RECEIPT", "LOGO"]).parse(form.get("purpose") ?? "DOCUMENT");
  if (purpose === "LOGO") {
    const { can } = await import("@/lib/auth/permissions");
    if (!can(ctx.role, "workspace.manage")) throw new ApiError(403, "Only administrators can change the logo.");
  }
  const saved = await saveUpload(ctx, file, purpose);
  if (purpose === "DOCUMENT") await enqueueJob("document.extract", { fileId: saved.id }, { workspaceId: ctx.workspaceId, maxAttempts: 3 });
  if (purpose === "LOGO") await db.workspace.update({ where: { id: ctx.workspaceId }, data: { logoFileId: saved.id } });
  return { id: saved.id, name: saved.name, mimeType: saved.mimeType, size: saved.size, extractionStatus: saved.extractionStatus };
}, { status: 201 });
