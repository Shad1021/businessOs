import { db } from "@/lib/db/prisma";
import { pruneRateLimits } from "@/lib/rate-limit";
import { sweepDocumentStatuses } from "@/lib/services/documents";
import { notifyUser } from "@/lib/services/notifications";
import { sweepSubscriptions } from "@/lib/billing/service";
import { enqueueJob } from "./queue";

/** Enqueues periodic maintenance at most once per hour/day (dedupe keys), then the runner executes it. */
export async function scheduleMaintenance() {
  const now = new Date();
  const hour = now.toISOString().slice(0, 13);
  const day = now.toISOString().slice(0, 10);
  await enqueueJob("maintenance.hourly", {}, { dedupeKey: `maintenance:hourly:${hour}`, maxAttempts: 2 });
  await enqueueJob("maintenance.daily", {}, { dedupeKey: `maintenance:daily:${day}`, maxAttempts: 3 });
}

export async function runMaintenance(kind: "hourly" | "daily") {
  if (kind === "hourly") {
    await sweepDocumentStatuses();
    // Re-queue emails stuck in FAILED with few attempts (provider outage recovery).
    const failed = await db.emailMessage.findMany({ where: { status: "FAILED", attempts: { lt: 5 }, createdAt: { gt: new Date(Date.now() - 2 * 86_400_000) } }, take: 50, select: { id: true, workspaceId: true, attempts: true } });
    for (const e of failed) await enqueueJob("email.send", { emailId: e.id }, { dedupeKey: `email-retry:${e.id}:${e.attempts}`, workspaceId: e.workspaceId ?? undefined });
    return;
  }
  await sweepSubscriptions();
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86_400_000);
  // Lead follow-up reminders
  const leads = await db.lead.findMany({ where: { status: { notIn: ["WON", "LOST"] }, followUpAt: { gte: start, lt: end }, assignedToId: { not: null } }, select: { id: true, name: true, workspaceId: true, assignedToId: true }, take: 2000 });
  for (const l of leads) await notifyUser(l.workspaceId, l.assignedToId!, { type: "FOLLOW_UP", title: `Follow up today: ${l.name}`, link: `/dashboard/leads/${l.id}`, email: true });
  // Task due reminders
  const tasks = await db.task.findMany({ where: { status: "OPEN", dueAt: { gte: start, lt: end }, assigneeId: { not: null } }, select: { title: true, workspaceId: true, assigneeId: true }, take: 2000 });
  for (const t of tasks) await notifyUser(t.workspaceId, t.assigneeId!, { type: "TASK_DUE", title: `Task due today: ${t.title}`, link: "/dashboard/tasks" });
  await pruneRateLimits();
  await db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: new Date(Date.now() - 30 * 86_400_000) } }] } });
  await db.authToken.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
  await db.job.deleteMany({ where: { status: "COMPLETED", updatedAt: { lt: new Date(Date.now() - 14 * 86_400_000) } } });
}
