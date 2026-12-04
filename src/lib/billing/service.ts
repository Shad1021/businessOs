import { randomUUID } from "node:crypto";
import type { PlanCode } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { appUrl } from "@/lib/request";
import { getPlans, PLAN_ORDER } from "./plans";
import { getUsage } from "./entitlements";
import { getBillingProvider } from "./provider";

const PERIOD_DAYS = 30;
const GRACE_DAYS = 7;

export async function getSubscription(workspaceId: string) {
  return db.subscription.upsert({ where: { workspaceId }, create: { workspaceId }, update: {} });
}

/** Starts a checkout for a paid plan. The plan is NOT activated here — only after verified payment. */
export async function startCheckout(ctx: WorkspaceContext, plan: PlanCode) {
  if (plan === "FREE") throw new ApiError(400, "Use downgrade to move to the Free plan.");
  const def = getPlans()[plan];
  const provider = getBillingProvider();
  if (!provider) throw new ApiError(503, "Online payments are not configured for this installation yet. Contact support to upgrade.");
  const current = await getSubscription(ctx.workspaceId);
  if (current.plan === plan && current.status === "ACTIVE" && current.currentPeriodEnd && current.currentPeriodEnd.getTime() - Date.now() > 5 * 86_400_000) {
    throw new ApiError(400, `You are already on the ${def.name} plan.`);
  }
  const reference = `bos_${randomUUID()}`;
  const payment = await db.billingPayment.create({ data: { workspaceId: ctx.workspaceId, plan, amount: def.monthlyPrice, currency: def.currency, provider: provider.name, providerRef: reference } });
  try {
    const { checkoutUrl } = await provider.createCheckout({ reference, amount: def.monthlyPrice, currency: def.currency, email: ctx.session.email, name: ctx.session.name, description: `${def.name} plan — ${ctx.workspace.name} (30 days)`, redirectUrl: appUrl("/api/billing/return") });
    await db.billingPayment.update({ where: { id: payment.id }, data: { checkoutUrl } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "BILLING_CHECKOUT_STARTED", type: "BillingPayment", id: payment.id, details: { plan } });
    return { checkoutUrl };
  } catch (error) {
    await db.billingPayment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: error instanceof Error ? error.message : "Checkout failed" } });
    throw new ApiError(502, "The payment provider could not start checkout. Please try again.");
  }
}

/** Verifies a payment with the provider and, only if it is confirmed for the right amount, activates the plan. Idempotent. */
export async function confirmPayment(reference: string) {
  const payment = await db.billingPayment.findUnique({ where: { providerRef: reference } });
  if (!payment) return null;
  if (payment.status === "PAID") return payment;
  const provider = getBillingProvider();
  if (!provider || provider.name !== payment.provider) return payment;
  const verified = await provider.verify(reference);
  if (verified.status === "PENDING") return payment;
  if (verified.status === "FAILED") return db.billingPayment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: "Payment was not successful." } });
  if (verified.currency !== payment.currency || verified.amount < Number(payment.amount)) {
    return db.billingPayment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: `Amount mismatch: received ${verified.currency} ${verified.amount}.` } });
  }
  return db.$transaction(async (tx) => {
    const claimed = await tx.billingPayment.updateMany({ where: { id: payment.id, status: { not: "PAID" } }, data: { status: "PAID", verifiedAt: new Date() } });
    if (!claimed.count) return tx.billingPayment.findUniqueOrThrow({ where: { id: payment.id } });
    const sub = await tx.subscription.upsert({ where: { workspaceId: payment.workspaceId }, create: { workspaceId: payment.workspaceId }, update: {} });
    const base = sub.plan === payment.plan && sub.currentPeriodEnd && sub.currentPeriodEnd > new Date() ? sub.currentPeriodEnd : new Date();
    await tx.subscription.update({
      where: { workspaceId: payment.workspaceId },
      data: { plan: payment.plan, status: "ACTIVE", pendingPlan: null, cancelAtPeriodEnd: false, currentPeriodStart: new Date(), currentPeriodEnd: new Date(base.getTime() + PERIOD_DAYS * 86_400_000), provider: payment.provider, providerRef: reference },
    });
    await audit({ workspaceId: payment.workspaceId, action: "SUBSCRIPTION_ACTIVATED", type: "Subscription", details: { plan: payment.plan, reference } }, tx);
    return tx.billingPayment.findUniqueOrThrow({ where: { id: payment.id } });
  });
}

/** Downgrades take effect at the end of the paid period so customers keep what they paid for. */
export async function scheduleDowngrade(ctx: WorkspaceContext, plan: PlanCode) {
  const sub = await getSubscription(ctx.workspaceId);
  if (PLAN_ORDER.indexOf(plan) >= PLAN_ORDER.indexOf(sub.plan)) throw new ApiError(400, "Choose a lower plan to downgrade.");
  const usage = await getUsage(ctx.workspaceId);
  const limits = getPlans()[plan].limits;
  if (limits.members !== null && usage.members > limits.members) throw new ApiError(400, `Remove members first: the ${getPlans()[plan].name} plan allows ${limits.members}.`);
  const immediate = sub.plan === "FREE" || !sub.currentPeriodEnd || sub.currentPeriodEnd < new Date();
  const updated = await db.subscription.update({ where: { workspaceId: ctx.workspaceId }, data: immediate ? { plan, status: "ACTIVE", pendingPlan: null, cancelAtPeriodEnd: false } : { pendingPlan: plan, cancelAtPeriodEnd: plan === "FREE" } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "SUBSCRIPTION_DOWNGRADE_SCHEDULED", type: "Subscription", details: { plan, immediate } });
  return updated;
}

export async function cancelSubscription(ctx: WorkspaceContext) {
  const sub = await getSubscription(ctx.workspaceId);
  if (sub.plan === "FREE") throw new ApiError(400, "You are on the Free plan.");
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "SUBSCRIPTION_CANCELLED", type: "Subscription" });
  return db.subscription.update({ where: { workspaceId: ctx.workspaceId }, data: { cancelAtPeriodEnd: true, pendingPlan: "FREE" } });
}

export async function resumeSubscription(ctx: WorkspaceContext) {
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "SUBSCRIPTION_RESUMED", type: "Subscription" });
  return db.subscription.update({ where: { workspaceId: ctx.workspaceId }, data: { cancelAtPeriodEnd: false, pendingPlan: null } });
}

/** Daily: apply scheduled downgrades, move unpaid renewals to PAST_DUE, then to Free after the grace period. */
export async function sweepSubscriptions() {
  const now = new Date();
  const due = await db.subscription.findMany({ where: { plan: { not: "FREE" }, currentPeriodEnd: { lt: now } } });
  for (const s of due) {
    if (s.cancelAtPeriodEnd || s.pendingPlan) {
      await db.subscription.update({ where: { id: s.id }, data: { plan: s.pendingPlan ?? "FREE", status: "ACTIVE", pendingPlan: null, cancelAtPeriodEnd: false, currentPeriodEnd: null } });
    } else if (s.status === "ACTIVE") {
      await db.subscription.update({ where: { id: s.id }, data: { status: "PAST_DUE" } });
      const { notifyRoles } = await import("@/lib/services/notifications");
      await notifyRoles(s.workspaceId, ["OWNER"], { type: "BILLING", title: "Your subscription has expired", body: `Renew within ${GRACE_DAYS} days to keep your plan features.`, link: "/dashboard/settings/billing", email: true });
    } else if (s.status === "PAST_DUE" && s.currentPeriodEnd && s.currentPeriodEnd.getTime() + GRACE_DAYS * 86_400_000 < now.getTime()) {
      await db.subscription.update({ where: { id: s.id }, data: { plan: "FREE", status: "ACTIVE", currentPeriodEnd: null } });
    }
  }
  // Expire abandoned checkouts.
  await db.billingPayment.updateMany({ where: { status: "PENDING", createdAt: { lt: new Date(now.getTime() - 2 * 86_400_000) } }, data: { status: "CANCELLED", failureReason: "Checkout not completed." } });
}
