import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { scheduleDowngrade } from "@/lib/billing/service";

/** Downgrade (takes effect at period end). Upgrades go through /api/billing/checkout. */
export const POST = workspaceRoute("billing.manage", async ({ request, ctx }) => {
  const { plan } = await parseJson(request, z.object({ plan: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]) }));
  return scheduleDowngrade(ctx, plan);
});
