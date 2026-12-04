import { NextResponse } from "next/server";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { createProduct, listProducts, productInputSchema, productListSchema } from "@/lib/services/products";

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const { products, categories, pagination } = await listProducts(ctx.workspaceId, parseQuery(request, productListSchema));
  return NextResponse.json({ ok: true, data: products, categories, pagination });
});

export const POST = workspaceRoute("products.write", async ({ request, ctx }) => createProduct(ctx, await parseJson(request, productInputSchema)), { status: 201 });
