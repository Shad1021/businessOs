import { parseJson, workspaceRoute } from "@/lib/http/api";
import { getProductOrThrow, productUpdateSchema, updateProduct } from "@/lib/services/products";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params }) => getProductOrThrow(ctx.workspaceId, params.id));
export const PATCH = workspaceRoute("products.write", async ({ request, ctx, params }) => updateProduct(ctx, params.id, await parseJson(request, productUpdateSchema)));
/** Products referenced by documents must be kept, so DELETE archives. */
export const DELETE = workspaceRoute("products.write", async ({ ctx, params }) => updateProduct(ctx, params.id, { status: "ARCHIVED" }));
