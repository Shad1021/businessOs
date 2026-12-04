import { publicRoute } from "@/lib/http/api";
import { pdfResponse } from "@/lib/pdf/document";
import { renderDocumentPdf } from "@/lib/pdf/business";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { getSharedDocument } from "@/lib/services/share";

export const GET = publicRoute(async ({ params }) => {
  const { ipAddress } = await requestMeta();
  await rateLimit(`share-pdf:${ipAddress ?? "unknown"}`, 60, 600);
  const doc = await getSharedDocument(params.token);
  return pdfResponse(await renderDocumentPdf(doc), `${doc.number}.pdf`);
});
