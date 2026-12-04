import { scheduleMaintenance } from "./lib/jobs/maintenance";
import { processJobs } from "./lib/jobs/runner";

/**
 * In-process scheduler for long-running Node servers (`next start`): ticks every minute to schedule
 * maintenance and process due jobs. Disable with JOBS_INLINE=false when an external cron calls
 * POST /api/jobs/run (e.g. serverless deployments).
 */
export function startScheduler() {
  if (process.env.JOBS_INLINE === "false" || process.env.NEXT_PHASE === "phase-production-build") return;
  const g = globalThis as unknown as { __bosScheduler?: NodeJS.Timeout };
  if (g.__bosScheduler) return;
  const tick = async () => {
    try {
      await scheduleMaintenance();
      await processJobs(50);
    } catch (error) {
      console.error("Scheduler tick failed", error);
    }
  };
  g.__bosScheduler = setInterval(tick, 60_000);
  setTimeout(tick, 10_000);
}
