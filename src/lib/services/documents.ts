import { Prisma, type DocumentStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { generateToken } from "@/lib/auth/tokens";
import { emitEvent } from "@/lib/automation/events";
import { computeTotals, dec } from "@/lib/money";
import { formatDate, formatMoney } from "@/lib/format";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";
import { logActivity } from "./activity";
import { nextDocumentNumber } from "./sequences";
import { checkLowStock } from "./products";

export type DocKind = "QUOTATION" | "INVOICE";
type Ctx = Pick<WorkspaceContext, "workspaceId" | "userId">;

export const KIND_LABEL: Record<DocKind, string> = { QUOTATION: "Quotation", INVOICE: "Invoice" };
export const INVOICE_OPEN: DocumentStatus[] = ["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE"];
export const INVOICE_COUNTED: DocumentStatus[] = [...INVOICE_OPEN, "PAID"];

const text = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const lineSchema = z.object({
  productId: z.string().max(40).optional().nullable(),
  description: z.string().trim().min(1).max(500),
  quantity: z.coerce.number().positive().max(1e9),
  unitPrice: z.coerce.number().min(0).max(1e12),
  discountRate: z.coerce.number().min(0).max(100).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(0),
});

export const documentInputSchema = z.object({
  customerId: z.string().min(1).max(40),
  title: text(200),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  issueDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional().nullable(),
  notes: text(4000),
  terms: text(4000),
  lines: z.array(lineSchema).min(1, "Add at least one line item.").max(200),
});

export const documentListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.string().max(30).optional(),
  customerId: z.string().max(40).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

/** Overdue/expired are derived from dates so they are always accurate, even before the nightly job runs. */
export function effectiveStatus(doc: { type: string; status: DocumentStatus; dueDate: Date | null }): DocumentStatus {
  const past = doc.dueDate && doc.dueDate.getTime() < startOfToday().getTime();
  if (doc.type === "INVOICE" && past && ["ISSUED", "SENT", "PARTIALLY_PAID"].includes(doc.status)) return "OVERDUE";
  if (doc.type === "QUOTATION" && past && doc.status === "SENT") return "EXPIRED";
  return doc.status;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function statusFilter(kind: DocKind, status?: string): Prisma.BusinessDocumentWhereInput {
  if (!status || status === "all") return {};
  const today = startOfToday();
  if (kind === "INVOICE") {
    if (status === "OVERDUE") return { OR: [{ status: "OVERDUE" }, { status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID"] }, dueDate: { lt: today } }] };
    if (status === "OPEN") return { status: { in: INVOICE_OPEN } };
  }
  if (kind === "QUOTATION" && status === "EXPIRED") return { OR: [{ status: "EXPIRED" }, { status: "SENT", dueDate: { lt: today } }] };
  return { status: status as DocumentStatus };
}

export async function listDocuments(workspaceId: string, kind: DocKind, q: z.infer<typeof documentListSchema>) {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 20)));
  const where: Prisma.BusinessDocumentWhereInput = {
    workspaceId,
    type: kind,
    AND: [
      statusFilter(kind, q.status),
      q.customerId ? { customerId: q.customerId } : {},
      q.from || q.to ? { issueDate: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {},
      q.search ? { OR: [{ number: { contains: q.search, mode: "insensitive" } }, { customerName: { contains: q.search, mode: "insensitive" } }, { title: { contains: q.search, mode: "insensitive" } }] } : {},
    ],
  };
  const [documents, total] = await db.$transaction([
    db.businessDocument.findMany({ where, orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }], skip: (page - 1) * limit, take: limit }),
    db.businessDocument.count({ where }),
  ]);
  return {
    documents: documents.map((d) => ({ ...d, status: effectiveStatus(d), balance: d.total.minus(d.amountPaid) })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getDocumentOrThrow(workspaceId: string, id: string, kind?: DocKind) {
  const doc = await db.businessDocument.findFirst({
    where: { id, workspaceId, ...(kind ? { type: kind } : {}) },
    include: {
      lineItems: { orderBy: { position: "asc" } },
      payments: { orderBy: { paidAt: "desc" } },
      customer: { select: { id: true, name: true, email: true, phone: true, company: true, address: true } },
    },
  });
  if (!doc) throw new ApiError(404, `${kind ? KIND_LABEL[kind] : "Document"} not found.`);
  return doc;
}

async function prepareLines(workspaceId: string, lines: z.infer<typeof lineSchema>[]) {
  const productIds = [...new Set(lines.map((l) => l.productId).filter(Boolean))] as string[];
  if (productIds.length) {
    const found = await db.product.count({ where: { workspaceId, id: { in: productIds } } });
    if (found !== productIds.length) throw new ApiError(400, "One or more selected products do not exist in this workspace.");
  }
  let totals;
  try {
    totals = computeTotals(lines);
  } catch (error) {
    throw new ApiError(400, error instanceof Error ? error.message : "Invalid line items.");
  }
  const rows = lines.map((l, i) => ({
    position: i,
    productId: l.productId || null,
    description: l.description,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    discountRate: l.discountRate,
    taxRate: l.taxRate,
    ...totals.lines[i],
  }));
  return { rows, totals };
}

function draftNumber() {
  return `DRAFT-${generateToken(6).toUpperCase()}`;
}

export async function createDocument(ctx: Ctx & { workspace?: { currency: string } }, kind: DocKind, input: z.infer<typeof documentInputSchema>, extra: { sourceQuotationId?: string } = {}) {
  const customer = await db.customer.findFirst({ where: { id: input.customerId, workspaceId: ctx.workspaceId } });
  if (!customer) throw new ApiError(400, "Select a customer from this workspace.");
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
  const { rows, totals } = await prepareLines(ctx.workspaceId, input.lines);
  const doc = await db.$transaction(async (tx) => {
    const created = await tx.businessDocument.create({
      data: {
        workspaceId: ctx.workspaceId,
        type: kind,
        status: "DRAFT",
        number: draftNumber(),
        customerId: customer.id,
        customerName: customer.company && customer.type === "BUSINESS" ? customer.company : customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: customer.address,
        title: input.title,
        currency: input.currency ?? workspace.currency,
        issueDate: input.issueDate ?? new Date(),
        dueDate: input.dueDate ?? null,
        notes: input.notes,
        terms: input.terms ?? workspace.paymentTerms,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        tax: totals.tax,
        total: totals.total,
        createdById: ctx.userId,
        sourceQuotationId: extra.sourceQuotationId,
        lineItems: { create: rows },
      },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: `${kind}_CREATED`, type: "BusinessDocument", id: created.id }, tx);
    return created;
  });
  return doc;
}

export async function updateDraft(ctx: Ctx, kind: DocKind, id: string, input: z.infer<typeof documentInputSchema>) {
  const existing = await getDocumentOrThrow(ctx.workspaceId, id, kind);
  if (existing.status !== "DRAFT") throw new ApiError(400, `Only draft ${KIND_LABEL[kind].toLowerCase()}s can be edited. Cancel it and create a new one instead.`);
  const customer = await db.customer.findFirst({ where: { id: input.customerId, workspaceId: ctx.workspaceId } });
  if (!customer) throw new ApiError(400, "Select a customer from this workspace.");
  const { rows, totals } = await prepareLines(ctx.workspaceId, input.lines);
  return db.$transaction(async (tx) => {
    await tx.documentLineItem.deleteMany({ where: { documentId: id } });
    const updated = await tx.businessDocument.update({
      where: { id },
      data: {
        customerId: customer.id,
        customerName: customer.company && customer.type === "BUSINESS" ? customer.company : customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: customer.address,
        title: input.title,
        currency: input.currency ?? existing.currency,
        issueDate: input.issueDate ?? existing.issueDate,
        dueDate: input.dueDate ?? null,
        notes: input.notes,
        terms: input.terms,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        tax: totals.tax,
        total: totals.total,
        lineItems: { create: rows },
      },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: `${kind}_UPDATED`, type: "BusinessDocument", id }, tx);
    return updated;
  });
}

export async function deleteDraft(ctx: Ctx, kind: DocKind, id: string) {
  const existing = await getDocumentOrThrow(ctx.workspaceId, id, kind);
  if (existing.status !== "DRAFT") throw new ApiError(400, "Only drafts can be deleted. Issued documents must be cancelled so the record is kept.");
  await db.$transaction(async (tx) => {
    await tx.businessDocument.delete({ where: { id } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: `${kind}_DRAFT_DELETED`, type: "BusinessDocument", id }, tx);
  });
}

/** Assigns the permanent number and moves the document out of draft (SENT for quotes, ISSUED for invoices). */
export async function finalizeDocument(ctx: Ctx, kind: DocKind, id: string, depth = 0) {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
  const result = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: DocumentStatus }[]>`SELECT status FROM "BusinessDocument" WHERE id = ${id} AND "workspaceId" = ${ctx.workspaceId} AND type = ${kind}::"DocumentType" FOR UPDATE`;
    if (!locked.length) throw new ApiError(404, `${KIND_LABEL[kind]} not found.`);
    if (locked[0].status !== "DRAFT") return { doc: await tx.businessDocument.findUniqueOrThrow({ where: { id }, include: { lineItems: true } }), changed: false };
    const number = await nextDocumentNumber(tx, ctx.workspaceId, kind, kind === "INVOICE" ? workspace.invoicePrefix : workspace.quotationPrefix);
    const doc = await tx.businessDocument.update({
      where: { id },
      data: { number, status: kind === "INVOICE" ? "ISSUED" : "SENT", shareToken: generateToken(24), issueDate: new Date() },
      include: { lineItems: true },
    });
    if (kind === "INVOICE") {
      // Issuing an invoice consumes tracked stock.
      for (const line of doc.lineItems) {
        if (!line.productId) continue;
        await tx.product.updateMany({ where: { id: line.productId, workspaceId: ctx.workspaceId, trackInventory: true }, data: { stockQuantity: { decrement: line.quantity } } });
      }
    }
    if (doc.customerId) {
      await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: doc.customerId, type: kind, body: `${KIND_LABEL[kind]} ${number} ${kind === "INVOICE" ? "issued" : "sent"} for ${formatMoney(doc.total, doc.currency)}.` }, tx);
    }
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: kind === "INVOICE" ? "INVOICE_ISSUED" : "QUOTATION_SENT", type: "BusinessDocument", id, details: { number } }, tx);
    return { doc, changed: true };
  });
  if (result.changed && kind === "INVOICE") {
    await emitEvent(ctx.workspaceId, "invoice.issued", { documentId: id, number: result.doc.number, customerId: result.doc.customerId, total: Number(result.doc.total), currency: result.doc.currency }, depth);
    const productIds = result.doc.lineItems.map((l) => l.productId).filter(Boolean) as string[];
    if (productIds.length) {
      const products = await db.product.findMany({ where: { id: { in: productIds }, trackInventory: true } });
      for (const p of products) {
        const sold = result.doc.lineItems.filter((l) => l.productId === p.id).reduce((a, l) => a.plus(l.quantity), dec(0));
        await checkLowStock(ctx.workspaceId, { ...p, stockQuantity: p.stockQuantity.plus(sold) }, p);
      }
    }
  }
  return result.doc;
}

export async function emailDocument(ctx: WorkspaceContext, kind: DocKind, id: string, message?: string) {
  let doc = await getDocumentOrThrow(ctx.workspaceId, id, kind);
  if (doc.status === "DRAFT") {
    await finalizeDocument(ctx, kind, id);
    doc = await getDocumentOrThrow(ctx.workspaceId, id, kind);
  }
  if (["CANCELLED", "VOID"].includes(doc.status)) throw new ApiError(400, "Cancelled documents cannot be sent.");
  const to = doc.customerEmail ?? doc.customer?.email;
  if (!to) throw new ApiError(400, "This customer has no email address. Add one to their profile or share the link another way.");
  const emailId = await queueEmail({
    to,
    workspaceId: ctx.workspaceId,
    template: `document:${kind}`,
    content: templates.document({
      workspace: ctx.workspace.name,
      kind: KIND_LABEL[kind],
      number: doc.number,
      amount: formatMoney(doc.total, doc.currency),
      url: appUrl(`/share/${doc.shareToken}`),
      message,
      dueDate: doc.dueDate ? formatDate(doc.dueDate) : undefined,
    }),
  });
  await db.businessDocument.update({ where: { id }, data: { sentAt: new Date() } });
  if (doc.customerId) await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: doc.customerId, type: "EMAIL", body: `${KIND_LABEL[kind]} ${doc.number} emailed to ${to}.` });
  return { emailId, to };
}

/** Quotation responses — used by staff and by the customer through the share link. */
export async function respondToQuotation(workspaceId: string, id: string, decision: "ACCEPTED" | "REJECTED", actor: { userId?: string | null; viaShareLink?: boolean }) {
  const doc = await db.businessDocument.findFirst({ where: { id, workspaceId, type: "QUOTATION" } });
  if (!doc) throw new ApiError(404, "Quotation not found.");
  const status = effectiveStatus(doc);
  if (status === "EXPIRED") throw new ApiError(400, "This quotation has expired.");
  if (!["SENT", "DRAFT"].includes(doc.status)) throw new ApiError(400, `This quotation is already ${doc.status.toLowerCase()}.`);
  if (doc.status === "DRAFT" && actor.viaShareLink) throw new ApiError(400, "This quotation has not been sent yet.");
  const updated = await db.$transaction(async (tx) => {
    const u = await tx.businessDocument.update({ where: { id }, data: { status: decision, respondedAt: new Date() } });
    await audit({ workspaceId, userId: actor.userId ?? null, action: `QUOTATION_${decision}`, type: "BusinessDocument", id, details: { viaShareLink: Boolean(actor.viaShareLink) } }, tx);
    if (doc.customerId) await logActivity({ workspaceId, userId: actor.userId, customerId: doc.customerId, type: "QUOTATION", body: `Quotation ${doc.number} ${decision.toLowerCase()}${actor.viaShareLink ? " by the customer" : ""}.` }, tx);
    return u;
  });
  if (decision === "ACCEPTED") await emitEvent(workspaceId, "quotation.accepted", { documentId: id, number: doc.number, customerId: doc.customerId, total: Number(doc.total) });
  if (actor.viaShareLink) {
    const { notifyRoles } = await import("./notifications");
    await notifyRoles(workspaceId, ["OWNER", "ADMIN", "MANAGER"], { type: "QUOTATION_RESPONSE", title: `Quotation ${doc.number} ${decision.toLowerCase()}`, body: `${doc.customerName ?? "The customer"} ${decision.toLowerCase()} quotation ${doc.number}.`, link: `/dashboard/quotations/${id}` });
  }
  return updated;
}

/** Creates a draft invoice from a quotation, copying the line items. Idempotent per quotation. */
export async function convertQuotationToInvoice(ctx: Ctx, quotationId: string) {
  const quote = await getDocumentOrThrow(ctx.workspaceId, quotationId, "QUOTATION");
  if (["REJECTED", "CANCELLED", "VOID"].includes(quote.status)) throw new ApiError(400, "This quotation cannot be converted.");
  const existing = await db.businessDocument.findFirst({ where: { workspaceId: ctx.workspaceId, type: "INVOICE", sourceQuotationId: quotationId, status: { notIn: ["CANCELLED", "VOID"] } } });
  if (existing) return existing;
  if (!quote.customerId) throw new ApiError(400, "This quotation's customer no longer exists.");
  const invoice = await createDocument(
    ctx,
    "INVOICE",
    {
      customerId: quote.customerId,
      title: quote.title,
      currency: quote.currency,
      notes: quote.notes,
      terms: quote.terms,
      dueDate: new Date(Date.now() + 14 * 86_400_000),
      lines: quote.lineItems.map((l) => ({
        productId: l.productId,
        description: l.description,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
        discountRate: Number(l.discountRate),
        taxRate: Number(l.taxRate),
      })),
    },
    { sourceQuotationId: quotationId },
  );
  if (quote.status === "SENT" || quote.status === "DRAFT") {
    await db.businessDocument.update({ where: { id: quotationId }, data: { status: "ACCEPTED", respondedAt: quote.respondedAt ?? new Date() } });
  }
  return invoice;
}

export async function cancelDocument(ctx: Ctx, kind: DocKind, id: string, reason?: string) {
  const doc = await getDocumentOrThrow(ctx.workspaceId, id, kind);
  if (doc.status === "DRAFT") throw new ApiError(400, "Delete the draft instead.");
  if (["CANCELLED", "VOID"].includes(doc.status)) return doc;
  if (kind === "INVOICE" && doc.payments.some((p) => p.status === "RECORDED")) {
    throw new ApiError(400, "This invoice has recorded payments. Void the payments first.");
  }
  return db.$transaction(async (tx) => {
    const updated = await tx.businessDocument.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    if (kind === "INVOICE") {
      for (const line of doc.lineItems) {
        if (!line.productId) continue;
        await tx.product.updateMany({ where: { id: line.productId, workspaceId: ctx.workspaceId, trackInventory: true }, data: { stockQuantity: { increment: line.quantity } } });
      }
    }
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: `${kind}_CANCELLED`, type: "BusinessDocument", id, details: { reason: reason ?? null } }, tx);
    return updated;
  });
}

/** Marks overdue invoices and expired quotations; emits invoice.overdue once per invoice. */
export async function sweepDocumentStatuses() {
  const today = startOfToday();
  const overdue = await db.businessDocument.findMany({
    where: { type: "INVOICE", status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID"] }, dueDate: { lt: today } },
    select: { id: true, workspaceId: true, number: true, customerId: true, total: true, amountPaid: true, currency: true },
    take: 500,
  });
  for (const inv of overdue) {
    const changed = await db.businessDocument.updateMany({ where: { id: inv.id, status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID"] } }, data: { status: "OVERDUE" } });
    if (changed.count) {
      await emitEvent(inv.workspaceId, "invoice.overdue", { documentId: inv.id, number: inv.number, customerId: inv.customerId, balance: Number(inv.total.minus(inv.amountPaid)), currency: inv.currency });
    }
  }
  const expired = await db.businessDocument.updateMany({ where: { type: "QUOTATION", status: "SENT", dueDate: { lt: today } }, data: { status: "EXPIRED" } });
  return { overdue: overdue.length, expired: expired.count };
}
