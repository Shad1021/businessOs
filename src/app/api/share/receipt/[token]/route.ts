import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { publicRoute } from "@/lib/http/api";
import { pdfResponse } from "@/lib/pdf/document";
import { renderReceiptPdf } from "@/lib/pdf/business";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { verifyReceiptToken } from "@/lib/services/payments";

export const GET = publicRoute(async ({ params }) => {
  const { ipAddress } = await requestMeta();
  await rateLimit(`share-receipt:${ipAddress ?? "unknown"}`, 60, 600);
  const id = await verifyReceiptToken(params.token);
  if (!id) throw new ApiError(404, "Receipt not found.");
  const payment = await db.payment.findUnique({ where: { id }, include: { invoice: true, customer: { select: { name: true, company: true, email: true, phone: true } } } });
  if (!payment) throw new ApiError(404, "Receipt not found.");
  return pdfResponse(await renderReceiptPdf(payment), `${payment.receiptNumber}.pdf`, true);
});
