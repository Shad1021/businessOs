import { z } from "zod";
import { ApiError } from "@/lib/http/errors";
import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { csvResponse, toCsv } from "@/lib/csv";
import { periodRange } from "@/lib/services/analytics";
import { exportRows } from "@/lib/services/reports";

export const GET = workspaceRoute("reports.view", async ({ request, ctx }) => {
  const q = parseQuery(request, z.object({ kind: z.enum(["invoices", "quotations", "payments", "expenses", "customers", "leads"]), period: z.string().optional(), from: z.string().optional(), to: z.string().optional() }));
  const r = periodRange(q.period, q.from, q.to);
  const data = await exportRows(ctx.workspaceId, q.kind, r.from, r.to);
  if (!data) throw new ApiError(400, "Unknown export.");
  return csvResponse(toCsv(data.header, data.rows), `${q.kind}-${r.from.toISOString().slice(0, 10)}.csv`);
});
