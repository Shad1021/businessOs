import { workspaceRoute } from "@/lib/http/api";
import { resumeSubscription } from "@/lib/billing/service";

export const POST = workspaceRoute("billing.manage", async ({ ctx }) => resumeSubscription(ctx));
