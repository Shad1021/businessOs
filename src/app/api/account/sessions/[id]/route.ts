import { db } from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { publicRoute } from "@/lib/http/api";

export const DELETE = publicRoute(async ({ params }) => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  const result = await db.session.updateMany({
    where: { id: params.id, userId: session.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (!result.count) throw new ApiError(404, "Session not found.");
  return { revoked: true };
});
