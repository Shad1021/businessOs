import { z } from "zod";
import { publicRoute, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { verifyEmailToken } from "@/lib/services/auth";

export const POST = publicRoute(async ({ request }) => {
  const { ipAddress } = await requestMeta();
  await rateLimit(`verify:${ipAddress ?? "unknown"}`, 20, 3600);
  const { token } = await parseJson(request, z.object({ token: z.string().min(10).max(200) }));
  await verifyEmailToken(token);
  return { verified: true };
});
