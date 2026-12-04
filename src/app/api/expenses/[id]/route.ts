import { parseJson, workspaceRoute } from "@/lib/http/api";
import { deleteExpense, expenseInputSchema, updateExpense } from "@/lib/services/expenses";

export const PATCH = workspaceRoute("expenses.write", async ({ request, ctx, params }) => updateExpense(ctx, params.id, await parseJson(request, expenseInputSchema.partial())));
export const DELETE = workspaceRoute("expenses.write", async ({ ctx, params }) => {
  await deleteExpense(ctx, params.id);
  return { deleted: true };
});
