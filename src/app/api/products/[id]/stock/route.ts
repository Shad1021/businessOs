import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { adjustStock } from "@/lib/services/products";

export const POST = workspaceRoute("products.write", async ({ request, ctx, params }) => {
  const { delta, reason } = await parseJson(request, z.object({ delta: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 1e9, "Enter a non-zero quantity."), reason: z.string().trim().min(2).max(200) }));
  return adjustStock(ctx, params.id, delta, reason);
});
