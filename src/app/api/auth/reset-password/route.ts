import { z } from "zod";
import { publicRoute, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { passwordSchema, resetPassword } from "@/lib/services/auth";

export const POST = publicRoute(async ({ request }) => {
  const { ipAddress } = await requestMeta();
  await rateLimit(`reset:${ipAddress ?? "unknown"}`, 10, 3600);
  const { token, password } = await parseJson(request, z.object({ token: z.string().min(10).max(200), password: passwordSchema }));
  await resetPassword(token, password);
  return { reset: true };
});
