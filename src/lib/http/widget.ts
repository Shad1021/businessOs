import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";

export async function widgetRateLimit(key: string, scope: string, limit: number, windowSeconds: number) {
  const { ipAddress } = await requestMeta();
  await rateLimit(`widget:${scope}:${key}:${ipAddress ?? "unknown"}`, limit, windowSeconds);
}
