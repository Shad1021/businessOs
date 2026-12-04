import { Prisma, type DocumentStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { emitEvent } from "@/lib/automation/events";
import { dec, paymentStatus } from "@/lib/money";
import { formatMoney } from "@/lib/format";
import { queueEmail } from "@/lib/email/send";
import { templates } from "@/lib/email/templates";
import { appUrl } from "@/lib/request";
import { logActivity } from "./activity";
import { nextDocumentNumber } from "./sequences";

export const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CARD", "CHEQUE", "OTHER"] as const;
export const METHOD_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  CASH: "Cash", BANK_TRANSFER: "Bank transfer", MOBILE_MONEY: "Mobile money", CARD: "Card", CHEQUE: "Cheque", OTHER: "Other",
};

export const paymentInputSchema = z.object({
  invoiceId: z.string().max(40).optional().nullable(),
  customerId: z.string().max(40).optional().nullable(),
  amount: z.coerce.number().positive().max(1e12),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  method: z.enum(PAYMENT_METHODS),
  paidAt: z.coerce.date().optional(),
  reference: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  notes: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
});

type Ctx = Pick<WorkspaceContext, "workspaceId" | "userId">;

/**
 * Records a manually received payment (cash, bank, mobile money…). This is a bookkeeping record entered by
 * staff — it never claims provider confirmation (`providerVerified` stays false).
 */
export async function recordPayment(ctx: Ctx, input: z.infer<typeof paymentInputSchema>) {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
  if (input.paidAt && input.paidAt.getTime() > Date.now() + 86_400_000) throw new ApiError(400, "Payment date cannot be in the future.");

  const payment = await db.$transaction(async (tx) => {
    let invoice: { id: string; number: string; total: Prisma.Decimal; amountPaid: Prisma.Decimal; currency: string; status: DocumentStatus; customerId: string | null } | null = null;
    let customerId = input.customerId ?? null;

    if (input.invoiceId) {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "BusinessDocument" WHERE id = ${input.invoiceId} AND "workspaceId" = ${ctx.workspaceId} AND type = 'INVOICE' FOR UPDATE`;
      if (!rows.length) throw new ApiError(404, "Invoice not found.");
      invoice = await tx.businessDocument.findUniqueOrThrow({
        where: { id: input.invoiceId },
        select: { id: true, number: true, total: true, amountPaid: true, currency: true, status: true, customerId: true },
      });
      if (invoice.status === "DRAFT") throw new ApiError(400, "Issue the invoice before recording a payment against it.");
      if (["CANCELLED", "VOID"].includes(invoice.status)) throw new ApiError(400, "Payments cannot be recorded against a cancelled invoice.");
      if (invoice.status === "PAID") throw new ApiError(400, "This invoice is already fully paid.");
      const currency = input.currency ?? invoice.currency;
      if (currency !== invoice.currency) throw new ApiError(400, `This invoice is in ${invoice.currency}. Record the payment in the same currency.`);
      const balance = invoice.total.minus(invoice.amountPaid);
      if (dec(input.amount).gt(balance)) throw new ApiError(400, `The amount exceeds the outstanding balance of ${formatMoney(balance, invoice.currency)}.`);
      customerId = invoice.customerId;
    } else if (customerId) {
      const customer = await tx.customer.findFirst({ where: { id: customerId, workspaceId: ctx.workspaceId }, select: { id: true } });
      if (!customer) throw new ApiError(400, "Customer not found.");
    }

    const receiptNumber = await nextDocumentNumber(tx, ctx.workspaceId, "RECEIPT", workspace.receiptPrefix);
    const created = await tx.payment.create({
      data: {
        workspaceId: ctx.workspaceId,
        invoiceId: invoice?.id ?? null,
        customerId,
        receiptNumber,
        amount: input.amount,
        currency: invoice?.currency ?? input.currency ?? workspace.currency,
        method: input.method,
        paidAt: input.paidAt ?? new Date(),
        reference: input.reference,
        notes: input.notes,
        recordedById: ctx.userId,
      },
    });

    if (invoice) {
      const paid = invoice.amountPaid.plus(created.amount);
      await tx.businessDocument.update({ where: { id: invoice.id }, data: { amountPaid: paid, status: paymentStatus(invoice.total, paid) } });
    }
    if (customerId) {
      await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId, type: "PAYMENT", body: `Payment ${receiptNumber} of ${formatMoney(created.amount, created.currency)} recorded${invoice ? ` against ${invoice.number}` : ""}.` }, tx);
    }
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "PAYMENT_RECORDED", type: "Payment", id: created.id, details: { receiptNumber, amount: created.amount.toString(), invoiceId: invoice?.id ?? null } }, tx);
    return created;
  });

  await emitEvent(ctx.workspaceId, "payment.recorded", { paymentId: payment.id, invoiceId: payment.invoiceId, customerId: payment.customerId, amount: Number(payment.amount), currency: payment.currency, receiptNumber: payment.receiptNumber });
  return payment;
}

export async function voidPayment(ctx: Ctx, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
    if (!payment) throw new ApiError(404, "Payment not found.");
    if (payment.status === "VOIDED") throw new ApiError(400, "This payment is already voided.");
    if (payment.invoiceId) {
      await tx.$queryRaw`SELECT id FROM "BusinessDocument" WHERE id = ${payment.invoiceId} FOR UPDATE`;
      const invoice = await tx.businessDocument.findUniqueOrThrow({ where: { id: payment.invoiceId } });
      const paid = Prisma.Decimal.max(invoice.amountPaid.minus(payment.amount), 0);
      const status = ["CANCELLED", "VOID"].includes(invoice.status) ? invoice.status : paymentStatus(invoice.total, paid);
      await tx.businessDocument.update({ where: { id: invoice.id }, data: { amountPaid: paid, status } });
    }
    const updated = await tx.payment.update({ where: { id }, data: { status: "VOIDED", voidedAt: new Date(), voidReason: reason } });
    if (payment.customerId) await logActivity({ workspaceId: ctx.workspaceId, userId: ctx.userId, customerId: payment.customerId, type: "PAYMENT", body: `Payment ${payment.receiptNumber} voided: ${reason}` }, tx);
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "PAYMENT_VOIDED", type: "Payment", id, details: { reason } }, tx);
    return updated;
  });
}

export async function emailReceipt(ctx: WorkspaceContext, id: string) {
  const payment = await db.payment.findFirst({ where: { id, workspaceId: ctx.workspaceId }, include: { customer: true } });
  if (!payment) throw new ApiError(404, "Payment not found.");
  if (!payment.customer?.email) throw new ApiError(400, "This customer has no email address.");
  const token = await receiptShareToken(payment.id);
  return queueEmail({
    to: payment.customer.email,
    workspaceId: ctx.workspaceId,
    template: "payment-receipt",
    content: templates.paymentReceipt({ workspace: ctx.workspace.name, receipt: payment.receiptNumber, amount: formatMoney(payment.amount, payment.currency), url: appUrl(`/api/share/receipt/${token}`) }),
  });
}

/** Receipts are shared via an HMAC-signed token (no DB column needed); see verifyReceiptToken. */
export async function receiptShareToken(paymentId: string) {
  const { createHmac } = await import("node:crypto");
  const sig = createHmac("sha256", process.env.AUTH_SECRET || "local-development-secret-change-me-please-32").update(`receipt:${paymentId}`).digest("base64url").slice(0, 32);
  return `${paymentId}.${sig}`;
}

export async function verifyReceiptToken(token: string) {
  const [id] = token.split(".");
  if (!id) return null;
  const expected = await receiptShareToken(id);
  const { safeEqual } = await import("@/lib/auth/tokens");
  return safeEqual(expected, token) ? id : null;
}
