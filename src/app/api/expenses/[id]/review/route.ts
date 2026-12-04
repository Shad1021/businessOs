import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { reviewExpense } from "@/lib/services/expenses";

export const POST = workspaceRoute("expenses.approve", async ({ request, ctx, params }) => {
  const { decision } = await parseJson(request, z.object({ decision: z.enum(["APPROVED", "REJECTED"]) }));
  return reviewExpense(ctx, params.id, decision);
});
