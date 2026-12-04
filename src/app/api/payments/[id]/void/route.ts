import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { voidPayment } from "@/lib/services/payments";

export const POST = workspaceRoute("payments.void", async ({ request, ctx, params }) => {
  const { reason } = await parseJson(request, z.object({ reason: z.string().trim().min(3).max(500) }));
  return voidPayment(ctx, params.id, reason);
});
