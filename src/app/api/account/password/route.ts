import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { publicRoute, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { changePassword, passwordSchema } from "@/lib/services/auth";

export const POST = publicRoute(async ({ request }) => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  await rateLimit(`change-password:${session.userId}`, 5, 900);
  const body = await parseJson(request, z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }));
  await changePassword(session.userId, body.currentPassword, body.newPassword, session.sessionId);
  return { changed: true };
});
