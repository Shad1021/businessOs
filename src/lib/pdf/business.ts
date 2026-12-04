import type { BusinessDocument, DocumentLineItem, Payment, Workspace } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { readFileBytes } from "@/lib/files/service";
import { formatDate, formatMoney } from "@/lib/format";
import { effectiveStatus } from "@/lib/services/documents";
import { METHOD_LABEL } from "@/lib/services/payments";
import { renderBusinessPdf } from "./document";

async function loadLogo(workspace: Workspace) {
  if (!workspace.logoFileId) return null;
  const file = await db.storedFile.findFirst({ where: { id: workspace.logoFileId, workspaceId: workspace.id } });
  if (!file || !["image/png", "image/jpeg"].includes(file.mimeType)) return null;
  try {
    return { bytes: await readFileBytes(file), type: file.mimeType === "image/png" ? ("png" as const) : ("jpeg" as const) };
  } catch {
    return null;
  }
}

function businessParty(w: Workspace) {
  return { name: w.name, lines: [w.address ?? "", [w.phone, w.email].filter(Boolean).join("  |  "), w.website ?? "", w.taxId ? `TIN: ${w.taxId}` : ""] };
}

export async function renderDocumentPdf(doc: BusinessDocument & { lineItems: DocumentLineItem[] }) {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: doc.workspaceId } });
  const kind = doc.type === "QUOTATION" ? "QUOTATION" : "INVOICE";
  const status = effectiveStatus(doc);
  const balance = doc.total.minus(doc.amountPaid);
  const meta: [string, string][] = [
    [kind === "QUOTATION" ? "Quotation date" : "Invoice date", formatDate(doc.issueDate)],
    ...(doc.dueDate ? [[kind === "QUOTATION" ? "Valid until" : "Due date", formatDate(doc.dueDate)] as [string, string]] : []),
    ["Currency", doc.currency],
  ];
  const totals: [string, string, boolean?][] = [["Subtotal", formatMoney(doc.subtotal, doc.currency)]];
  if (doc.discountTotal.gt(0)) totals.push(["Discount", `- ${formatMoney(doc.discountTotal, doc.currency)}`]);
  if (doc.tax.gt(0)) totals.push(["Tax", formatMoney(doc.tax, doc.currency)]);
  totals.push(["Total", formatMoney(doc.total, doc.currency), kind === "QUOTATION" || doc.amountPaid.eq(0)]);
  if (kind === "INVOICE" && doc.amountPaid.gt(0)) {
    totals.push(["Amount paid", formatMoney(doc.amountPaid, doc.currency)]);
    totals.push(["Balance due", formatMoney(balance, doc.currency), true]);
  }
  return renderBusinessPdf({
    kind,
    number: doc.status === "DRAFT" ? "DRAFT" : doc.number,
    status,
    currency: doc.currency,
    business: businessParty(workspace),
    logo: await loadLogo(workspace),
    customer: doc.customerName ? { name: doc.customerName, lines: [doc.customerAddress ?? "", doc.customerEmail ?? "", doc.customerPhone ?? ""] } : null,
    meta,
    lines: doc.lineItems.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discountRate: l.discountRate, taxRate: l.taxRate, total: l.total })),
    totals,
    notes: [doc.title, doc.notes].filter(Boolean).join("\n\n") || null,
    terms: doc.terms,
    footer: workspace.documentFooter,
  });
}

export async function renderReceiptPdf(payment: Payment & { invoice: BusinessDocument | null; customer: { name: string; company: string | null; email: string | null; phone: string | null } | null }) {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: payment.workspaceId } });
  const meta: [string, string][] = [
    ["Payment date", formatDate(payment.paidAt)],
    ["Method", METHOD_LABEL[payment.method]],
    ...(payment.reference ? [["Reference", payment.reference] as [string, string]] : []),
    ...(payment.invoice ? [["Invoice", payment.invoice.number] as [string, string]] : []),
  ];
  const totals: [string, string, boolean?][] = [["Amount received", formatMoney(payment.amount, payment.currency), true]];
  if (payment.invoice) {
    totals.push(["Invoice total", formatMoney(payment.invoice.total, payment.currency)]);
    totals.push(["Balance remaining", formatMoney(payment.invoice.total.minus(payment.invoice.amountPaid), payment.currency)]);
  }
  return renderBusinessPdf({
    kind: "RECEIPT",
    number: payment.receiptNumber,
    status: payment.status === "VOIDED" ? "VOIDED" : "PAYMENT RECORDED",
    currency: payment.currency,
    business: businessParty(workspace),
    logo: await loadLogo(workspace),
    customer: payment.customer ? { name: payment.customer.company || payment.customer.name, lines: [payment.customer.email ?? "", payment.customer.phone ?? ""] } : null,
    meta,
    lines: [],
    totals,
    notes: payment.notes,
    terms: payment.status === "VOIDED" ? `This receipt was voided${payment.voidReason ? `: ${payment.voidReason}` : "."}` : "This receipt confirms a payment recorded by the business.",
    footer: workspace.documentFooter,
  });
}
