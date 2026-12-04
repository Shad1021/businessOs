import { parseJson, workspaceRoute } from "@/lib/http/api";
import { customerUpdateSchema, getCustomerOrThrow, getCustomerProfile, updateCustomer } from "@/lib/services/customers";

/** GET returns the customer; `?include=profile` adds documents, payments, balances and activity. */
export const GET = workspaceRoute("workspace.view", async ({ request, ctx, params }) =>
  request.nextUrl.searchParams.get("include") === "profile" ? getCustomerProfile(ctx.workspaceId, params.id) : getCustomerOrThrow(ctx.workspaceId, params.id),
);

export const PATCH = workspaceRoute("customers.write", async ({ request, ctx, params }) => updateCustomer(ctx, params.id, await parseJson(request, customerUpdateSchema)));

/**
 * DELETE archives the customer instead of destroying it, so invoices, payments and history are preserved.
 * Restore with PATCH { archived: false }.
 */
export const DELETE = workspaceRoute("customers.archive", async ({ ctx, params }) => {
  await updateCustomer(ctx, params.id, { archived: true });
  return { archived: true, message: "Customer archived. It can be restored from the archived customers view." };
});
