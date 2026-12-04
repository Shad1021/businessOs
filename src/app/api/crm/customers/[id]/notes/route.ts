import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { addCustomerNote } from "@/lib/services/customers";

export const POST = workspaceRoute("customers.write", async ({ request, ctx, params }) => {
  const { body } = await parseJson(request, z.object({ body: z.string().trim().min(1).max(5000) }));
  return addCustomerNote(ctx, params.id, body);
}, { status: 201 });
