import { db } from "@/lib/db/prisma";
import { getSession, revokeOtherSessions } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { publicRoute } from "@/lib/http/api";

export const GET = publicRoute(async () => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  const sessions = await db.session.findMany({
    where: { userId: session.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true },
  });
  return sessions.map((s) => ({ ...s, current: s.id === session.sessionId }));
});

/** Signs out every other device. */
export const DELETE = publicRoute(async () => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  await revokeOtherSessions(session.userId, session.sessionId);
  return { revoked: true };
});
