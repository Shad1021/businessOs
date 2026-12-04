import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";

export type JobOptions = { runAt?: Date; dedupeKey?: string; workspaceId?: string; maxAttempts?: number };

/**
 * Enqueues a background job in the database-backed queue. Jobs are processed by the runner
 * (`processJobs`) which is invoked in-process after enqueueing and by `POST /api/jobs/run` (cron).
 */
export async function enqueueJob(type: string, payload: Prisma.InputJsonValue, options: JobOptions = {}) {
  try {
    const job = await db.job.create({
      data: {
        type,
        payload,
        runAt: options.runAt ?? new Date(),
        dedupeKey: options.dedupeKey,
        workspaceId: options.workspaceId,
        maxAttempts: options.maxAttempts ?? 5,
      },
    });
    if (!options.runAt || options.runAt.getTime() <= Date.now()) kickRunner();
    return job;
  } catch (error) {
    // Unique dedupeKey violation: an identical job already exists.
    if (typeof error === "object" && error && "code" in error && (error as { code: string }).code === "P2002") return null;
    throw error;
  }
}

let kickScheduled = false;
/** Opportunistically processes due jobs shortly after the current request finishes (long-running servers). */
export function kickRunner() {
  if (process.env.JOBS_INLINE === "false" || kickScheduled) return;
  kickScheduled = true;
  setTimeout(() => {
    kickScheduled = false;
    import("./runner").then((m) => m.processJobs(10)).catch((error) => console.error("Job runner failed", error));
  }, 50);
}
