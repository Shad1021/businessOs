import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth/tokens";
import { processJobs } from "@/lib/jobs/runner";
import { scheduleMaintenance } from "@/lib/jobs/maintenance";

/**
 * Cron endpoint: call every minute with `Authorization: Bearer $CRON_SECRET`.
 * Schedules hourly/daily maintenance (idempotent) and processes due background jobs.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  await scheduleMaintenance();
  const result = await processJobs(100);
  return NextResponse.json({ ok: true, ...result });
}
