import { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { jobHandlers } from "./handlers";

const LOCK_TIMEOUT_MS = 10 * 60 * 1000;

function backoff(attempt: number) {
  return Math.min(60 * 60, 30 * 2 ** (attempt - 1)) * 1000;
}

/** Claims due jobs with SKIP LOCKED so concurrent runners never process the same job twice. */
export async function processJobs(limit = 20) {
  const staleBefore = new Date(Date.now() - LOCK_TIMEOUT_MS);
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE "Job" SET status = 'RUNNING', "lockedAt" = now(), attempts = attempts + 1, "updatedAt" = now()
    WHERE id IN (
      SELECT id FROM "Job"
      WHERE (status = 'PENDING' AND "runAt" <= now())
         OR (status = 'RUNNING' AND "lockedAt" < ${staleBefore})
      ORDER BY "runAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;

  const results = { processed: 0, failed: 0 };
  for (const { id } of claimed) {
    const job = await db.job.findUnique({ where: { id } });
    if (!job) continue;
    const handler = jobHandlers[job.type];
    try {
      if (!handler) throw new Error(`No handler registered for job type "${job.type}".`);
      await handler(job.payload as Prisma.JsonObject, job);
      await db.job.update({ where: { id }, data: { status: "COMPLETED", lockedAt: null, lastError: null } });
      results.processed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const exhausted = job.attempts >= job.maxAttempts;
      await db.job.update({
        where: { id },
        data: {
          status: exhausted ? "FAILED" : "PENDING",
          lockedAt: null,
          lastError: message.slice(0, 2000),
          runAt: exhausted ? job.runAt : new Date(Date.now() + backoff(job.attempts)),
        },
      });
      results.failed += 1;
      console.error(`Job ${job.type} (${id}) failed (attempt ${job.attempts}/${job.maxAttempts}):`, message);
    }
  }
  return results;
}
