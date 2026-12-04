import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";

/**
 * Database-backed sliding-window rate limiter. Works across multiple app instances without Redis.
 * Throws ApiError(429) when the limit is exceeded.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const since = new Date(Date.now() - windowSeconds * 1000);
  const hits = await db.rateLimitHit.count({ where: { key, createdAt: { gte: since } } });
  if (hits >= limit) {
    throw new ApiError(429, "Too many requests. Please wait a moment and try again.");
  }
  await db.rateLimitHit.create({ data: { key } });
}

export async function pruneRateLimits() {
  await db.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } });
  await db.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
}

export const LOGIN_WINDOW_MINUTES = 15;
export const LOGIN_MAX_FAILURES_PER_EMAIL = 5;
export const LOGIN_MAX_FAILURES_PER_IP = 30;

export async function assertLoginAllowed(email: string, ipAddress: string | null) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000);
  const [byEmail, byIp] = await Promise.all([
    db.loginAttempt.count({ where: { email, success: false, createdAt: { gte: since } } }),
    ipAddress ? db.loginAttempt.count({ where: { ipAddress, success: false, createdAt: { gte: since } } }) : Promise.resolve(0),
  ]);
  if (byEmail >= LOGIN_MAX_FAILURES_PER_EMAIL || byIp >= LOGIN_MAX_FAILURES_PER_IP) {
    throw new ApiError(429, `Too many failed sign-in attempts. Try again in ${LOGIN_WINDOW_MINUTES} minutes or reset your password.`);
  }
}
