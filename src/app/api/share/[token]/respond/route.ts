import { z } from "zod";
import { parseJson, publicRoute } from "@/lib/http/api";
import { ApiError } from "@/lib/http/errors";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { respondToQuotation } from "@/lib/services/documents";
import { getSharedDocument } from "@/lib/services/share";

/** Lets the customer accept or reject a quotation from its share link. */
export const POST = publicRoute(async ({ request, params }) => {
  const { ipAddress } = await requestMeta();
  await rateLimit(`share-respond:${ipAddress ?? "unknown"}`, 10, 600);
  const { decision } = await parseJson(request, z.object({ decision: z.enum(["ACCEPTED", "REJECTED"]) }));
  const doc = await getSharedDocument(params.token);
  if (doc.type !== "QUOTATION") throw new ApiError(400, "Only quotations can be accepted or rejected.");
  const updated = await respondToQuotation(doc.workspaceId, doc.id, decision, { viaShareLink: true });
  return { status: updated.status };
});
