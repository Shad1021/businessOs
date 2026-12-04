import { db } from "@/lib/db/prisma";
import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { csvResponse, toCsv } from "@/lib/csv";
import { expenseListSchema, expenseWhere } from "@/lib/services/expenses";

export const GET = workspaceRoute("finance.view", async ({ request, ctx }) => {
  const q = parseQuery(request, expenseListSchema);
  const rows = await db.expense.findMany({ where: expenseWhere(ctx.workspaceId, q), orderBy: { spentAt: "asc" }, include: { category: true }, take: 50_000 });
  return csvResponse(
    toCsv(["Date", "Description", "Vendor", "Category", "Amount", "Currency", "Method", "Reference", "Status"], rows.map((e) => [e.spentAt.toISOString().slice(0, 10), e.description, e.vendor, e.category?.name, e.amount.toString(), e.currency, e.method, e.reference, e.status])),
    "expenses.csv",
  );
});
