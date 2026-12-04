import { workspaceRoute } from "@/lib/http/api";
import { emailReceipt } from "@/lib/services/payments";

export const POST = workspaceRoute("payments.record", async ({ ctx, params }) => ({ emailId: await emailReceipt(ctx, params.id) }));
