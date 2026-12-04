import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { startCheckout } from "@/lib/billing/service";

export const POST = workspaceRoute("billing.manage", async ({ request, ctx }) => {
  const { plan } = await parseJson(request, z.object({ plan: z.enum(["STARTER", "PROFESSIONAL", "BUSINESS"]) }));
  return startCheckout(ctx, plan);
});
