import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { parseJson, publicRoute } from "@/lib/http/api";
import { acceptInvitation } from "@/lib/services/workspace";

export const POST = publicRoute(async ({ request }) => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Sign in or create an account to accept this invitation.");
  const { token } = await parseJson(request, z.object({ token: z.string().min(10).max(200) }));
  const workspace = await acceptInvitation(token, { userId: session.userId, email: session.email, sessionId: session.sessionId });
  return { workspace, next: "/dashboard" };
});
