import { z } from "zod";
import { publicRoute, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { emailSchema, requestPasswordReset } from "@/lib/services/auth";

export const POST = publicRoute(async ({ request }) => {
  const { email } = await parseJson(request, z.object({ email: emailSchema }));
  const { ipAddress } = await requestMeta();
  await rateLimit(`forgot:${ipAddress ?? "unknown"}`, 10, 3600);
  await rateLimit(`forgot-email:${email}`, 3, 3600);
  await requestPasswordReset(email);
  return { message: "If an account exists for that email, a reset link is on its way." };
});
