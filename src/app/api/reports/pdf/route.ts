import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { z } from "zod";
import { pdfResponse } from "@/lib/pdf/document";
import { renderReportPdf } from "@/lib/pdf/report";
import { buildReport, describeRange, reportSections } from "@/lib/services/reports";

export const GET = workspaceRoute("reports.view", async ({ request, ctx }) => {
  const q = parseQuery(request, z.object({ period: z.string().optional(), from: z.string().optional(), to: z.string().optional() }));
  const report = await buildReport(ctx.workspaceId, ctx.workspace.currency, q);
  const bytes = await renderReportPdf({ title: "Business report", subtitle: `${report.range.label}: ${describeRange(report.range.from, report.range.to)}`, business: ctx.workspace.name, sections: reportSections(report) });
  return pdfResponse(bytes, `business-report-${report.range.from.toISOString().slice(0, 10)}.pdf`);
});
