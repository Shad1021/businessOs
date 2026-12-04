import { db } from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { publicRoute } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { sendVerificationEmail } from "@/lib/services/auth";

export const POST = publicRoute(async () => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in first.");
  if (session.emailVerified) return { alreadyVerified: true };
  await rateLimit(`resend-verify:${session.userId}`, 3, 3600);
  const user = await db.user.findUniqueOrThrow({ where: { id: session.userId } });
  await sendVerificationEmail(user);
  return { sent: true };
});
