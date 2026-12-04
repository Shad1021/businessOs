import { db } from "@/lib/db/prisma";
import { workspaceRoute } from "@/lib/http/api";
import { getPlans, PLAN_ORDER } from "@/lib/billing/plans";
import { getUsage } from "@/lib/billing/entitlements";
import { getBillingProvider } from "@/lib/billing/provider";
import { getSubscription } from "@/lib/billing/service";

export const GET = workspaceRoute("workspace.view", async ({ ctx }) => {
  const [subscription, usage, history] = await Promise.all([getSubscription(ctx.workspaceId), getUsage(ctx.workspaceId), db.billingPayment.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "desc" }, take: 50 })]);
  return { subscription, usage, plans: PLAN_ORDER.map((p) => getPlans()[p]), history, paymentsEnabled: Boolean(getBillingProvider()) };
});
