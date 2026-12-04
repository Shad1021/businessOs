import { workspaceRoute } from "@/lib/http/api";
import { cancelSubscription } from "@/lib/billing/service";

export const POST = workspaceRoute("billing.manage", async ({ ctx }) => cancelSubscription(ctx));
