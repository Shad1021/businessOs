import type { PlanCode } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { getPlans, LIMIT_LABELS, type LimitKey, type PlanDefinition } from "./plans";

const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};

export async function getWorkspacePlan(workspaceId: string): Promise<PlanDefinition> {
  const sub = await db.subscription.findUnique({ where: { workspaceId }, select: { plan: true, status: true } });
  // Only an ACTIVE (or grace-period PAST_DUE) subscription grants paid entitlements.
  const plan: PlanCode = sub && (sub.status === "ACTIVE" || sub.status === "PAST_DUE") ? sub.plan : "FREE";
  return getPlans()[plan];
}

export async function getUsage(workspaceId: string): Promise<Record<LimitKey, number>> {
  const since = monthStart();
  const [members, customers, aiRequests, files, conversations, automationRuns, storage] = await Promise.all([
    db.workspaceMember.count({ where: { workspaceId } }),
    db.customer.count({ where: { workspaceId, archivedAt: null } }),
    db.aiUsage.count({ where: { workspaceId, createdAt: { gte: since } } }),
    db.storedFile.count({ where: { workspaceId } }),
    db.conversation.count({ where: { workspaceId, createdAt: { gte: since } } }),
    db.automationRun.count({ where: { workspaceId, startedAt: { gte: since } } }),
    db.storedFile.aggregate({ where: { workspaceId }, _sum: { size: true } }),
  ]);
  return { members, customers, aiRequests, files, conversations, automationRuns, storageMb: Math.ceil((storage._sum.size ?? 0) / 1_048_576) };
}

/** Throws 402 when adding `increment` more of `key` would exceed the plan. */
export async function assertWithinLimit(workspaceId: string, key: LimitKey, increment = 1) {
  const plan = await getWorkspacePlan(workspaceId);
  const limit = plan.limits[key];
  if (limit === null) return;
  const usage = await getUsage(workspaceId);
  let current = usage[key];
  if (key === "members") {
    current += await db.workspaceInvitation.count({ where: { workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } });
  }
  if (current + increment > limit) {
    throw new ApiError(402, `Your ${plan.name} plan allows ${limit.toLocaleString()} ${LIMIT_LABELS[key].toLowerCase()}. Upgrade your plan to continue.`);
  }
}

export async function assertFeature(workspaceId: string, feature: keyof PlanDefinition["features"]) {
  const plan = await getWorkspacePlan(workspaceId);
  if (!plan.features[feature]) throw new ApiError(402, `This feature is not included in the ${plan.name} plan.`);
}
