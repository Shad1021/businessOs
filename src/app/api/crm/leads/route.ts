import { NextResponse } from "next/server";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { createLead, leadInputSchema, leadListSchema, listLeads } from "@/lib/services/leads";

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const { leads, pagination } = await listLeads(ctx.workspaceId, parseQuery(request, leadListSchema));
  return NextResponse.json({ ok: true, data: leads, pagination });
});

export const POST = workspaceRoute("leads.write", async ({ request, ctx }) => createLead(ctx, await parseJson(request, leadInputSchema)), { status: 201 });
