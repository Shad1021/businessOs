import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";

/** Public share links: an unguessable 192-bit token grants read access to exactly one issued document. */
export async function getSharedDocument(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) throw new ApiError(404, "Document not found.");
  const doc = await db.businessDocument.findUnique({
    where: { shareToken: token },
    include: { lineItems: { orderBy: { position: "asc" } }, workspace: { select: { name: true, email: true, phone: true, address: true, website: true, logoFileId: true } } },
  });
  if (!doc || doc.status === "DRAFT") throw new ApiError(404, "Document not found.");
  return doc;
}
