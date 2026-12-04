import { NextResponse } from "next/server";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { createCustomer, customerInputSchema, customerListSchema, listCustomers } from "@/lib/services/customers";

/**
 * GET /api/crm/customers — workspace customers.
 * Query: search, type (INDIVIDUAL|BUSINESS), status (active|archived|all), sort (newest|oldest|name), page, limit.
 * Response shape is unchanged: { ok, data: Customer[], pagination }.
 */
export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const q = parseQuery(request, customerListSchema);
  const { customers, pagination } = await listCustomers(ctx.workspaceId, q);
  return NextResponse.json({ ok: true, data: customers, pagination });
});

/** POST /api/crm/customers — create a customer in the current workspace. */
export const POST = workspaceRoute("customers.write", async ({ request, ctx }) => createCustomer(ctx, await parseJson(request, customerInputSchema)), { status: 201 });
