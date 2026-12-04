import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/http/errors";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { pdfResponse } from "@/lib/pdf/document";
import { renderDocumentPdf } from "@/lib/pdf/business";
import {
  cancelDocument,
  convertQuotationToInvoice,
  createDocument,
  deleteDraft,
  documentInputSchema,
  documentListSchema,
  effectiveStatus,
  emailDocument,
  finalizeDocument,
  getDocumentOrThrow,
  listDocuments,
  respondToQuotation,
  updateDraft,
  type DocKind,
} from "@/lib/services/documents";


/** Shared route handlers for quotations and invoices. */
export function documentRoutes(kind: DocKind) {
  return {
    collection: {
      GET: workspaceRoute("workspace.view", async ({ request, ctx }) => {
        const { documents, pagination } = await listDocuments(ctx.workspaceId, kind, parseQuery(request, documentListSchema));
        return NextResponse.json({ ok: true, data: documents, pagination });
      }),
      POST: workspaceRoute("documents.write", async ({ request, ctx }) => createDocument(ctx, kind, await parseJson(request, documentInputSchema)), { status: 201 }),
    },
    item: {
      GET: workspaceRoute("workspace.view", async ({ ctx, params }) => {
        const doc = await getDocumentOrThrow(ctx.workspaceId, params.id, kind);
        return { ...doc, status: effectiveStatus(doc), balance: doc.total.minus(doc.amountPaid) };
      }),
      PUT: workspaceRoute("documents.write", async ({ request, ctx, params }) => updateDraft(ctx, kind, params.id, await parseJson(request, documentInputSchema))),
      DELETE: workspaceRoute("documents.write", async ({ ctx, params }) => {
        await deleteDraft(ctx, kind, params.id);
        return { deleted: true };
      }),
    },
    /** POST { action: "finalize" | "email" | "cancel" | "accept" | "reject" | "convert", message?, reason? } */
    action: workspaceRoute("documents.write", async ({ request, ctx, params }) => {
      const body = await parseJson(
        request,
        z.object({ action: z.enum(["finalize", "email", "cancel", "accept", "reject", "convert"]), message: z.string().trim().max(2000).optional(), reason: z.string().trim().max(500).optional() }),
      );
      switch (body.action) {
        case "finalize":
          return finalizeDocument(ctx, kind, params.id);
        case "email":
          return emailDocument(ctx, kind, params.id, body.message);
        case "cancel":
          if (!can(ctx.role, "documents.cancel")) throw new ApiError(403, "Only managers can cancel documents.");
          return cancelDocument(ctx, kind, params.id, body.reason);
        case "accept":
        case "reject":
          if (kind !== "QUOTATION") throw new ApiError(400, "Only quotations can be accepted or rejected.");
          return respondToQuotation(ctx.workspaceId, params.id, body.action === "accept" ? "ACCEPTED" : "REJECTED", { userId: ctx.userId });
        case "convert":
          if (kind !== "QUOTATION") throw new ApiError(400, "Only quotations can be converted to invoices.");
          return convertQuotationToInvoice(ctx, params.id);
      }
    }),
    pdf: workspaceRoute("workspace.view", async ({ ctx, params, request }) => {
      const doc = await getDocumentOrThrow(ctx.workspaceId, params.id, kind);
      const bytes = await renderDocumentPdf(doc);
      return pdfResponse(bytes, `${doc.status === "DRAFT" ? `draft-${kind.toLowerCase()}` : doc.number}.pdf`, request.nextUrl.searchParams.get("inline") === "1");
    }),
  };
}
