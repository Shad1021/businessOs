import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { workspaceRoute } from "@/lib/http/api";
import { pdfResponse } from "@/lib/pdf/document";
import { renderReceiptPdf } from "@/lib/pdf/business";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params, request }) => {
  const payment = await db.payment.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId }, include: { invoice: true, customer: { select: { name: true, company: true, email: true, phone: true } } } });
  if (!payment) throw new ApiError(404, "Payment not found.");
  return pdfResponse(await renderReceiptPdf(payment), `${payment.receiptNumber}.pdf`, request.nextUrl.searchParams.get("inline") === "1");
});
