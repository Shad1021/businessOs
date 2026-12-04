import { NextResponse } from "next/server";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { createExpense, expenseInputSchema, expenseListSchema, listExpenses } from "@/lib/services/expenses";

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const { expenses, totals, pagination } = await listExpenses(ctx.workspaceId, parseQuery(request, expenseListSchema));
  return NextResponse.json({ ok: true, data: expenses, totals, pagination });
});
export const POST = workspaceRoute("expenses.write", async ({ request, ctx }) => createExpense(ctx, await parseJson(request, expenseInputSchema)), { status: 201 });
