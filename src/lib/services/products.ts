import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import type { WorkspaceContext } from "@/lib/auth/context";
import { emitEvent } from "@/lib/automation/events";

const text = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const productInputSchema = z.object({
  type: z.enum(["PRODUCT", "SERVICE"]).default("PRODUCT"),
  name: z.string().trim().min(1).max(160),
  description: text(2000),
  sku: text(60),
  category: text(80),
  unit: text(30),
  price: z.coerce.number().min(0).max(1e12),
  costPrice: z.coerce.number().min(0).max(1e12).optional().nullable(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  taxRate: z.coerce.number().min(0).max(100).optional().nullable(),
  trackInventory: z.boolean().optional(),
  stockQuantity: z.coerce.number().min(-1e9).max(1e12).optional(),
  lowStockThreshold: z.coerce.number().min(0).max(1e12).optional().nullable(),
});

export const productUpdateSchema = productInputSchema.partial().extend({ status: z.enum(["ACTIVE", "ARCHIVED"]).optional() }).strict();

export const productListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  type: z.enum(["PRODUCT", "SERVICE"]).optional(),
  category: z.string().trim().max(80).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED", "all"]).optional().default("ACTIVE"),
  stock: z.enum(["low"]).optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

export function isLowStock(p: { trackInventory: boolean; stockQuantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal | null }) {
  return p.trackInventory && p.lowStockThreshold !== null && p.stockQuantity.lte(p.lowStockThreshold);
}

export async function lowStockProducts(workspaceId: string, take = 50) {
  return db.$queryRaw<{ id: string; name: string; sku: string | null; stockQuantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal; unit: string | null }[]>`
    SELECT id, name, sku, "stockQuantity", "lowStockThreshold", unit FROM "Product"
    WHERE "workspaceId" = ${workspaceId} AND status = 'ACTIVE' AND "trackInventory" = true
      AND "lowStockThreshold" IS NOT NULL AND "stockQuantity" <= "lowStockThreshold"
    ORDER BY "stockQuantity" ASC LIMIT ${take}`;
}

export async function listProducts(workspaceId: string, q: z.infer<typeof productListSchema>) {
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(200, Math.max(1, Math.floor(q.limit || 25)));
  let lowIds: string[] | undefined;
  if (q.stock === "low") lowIds = (await lowStockProducts(workspaceId, 1000)).map((p) => p.id);
  const where: Prisma.ProductWhereInput = {
    workspaceId,
    ...(q.status === "all" ? {} : { status: q.status }),
    ...(q.type ? { type: q.type } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(lowIds ? { id: { in: lowIds } } : {}),
    ...(q.search
      ? { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { sku: { contains: q.search, mode: "insensitive" } }, { description: { contains: q.search, mode: "insensitive" } }] }
      : {}),
  };
  const [products, total, categories] = await Promise.all([
    db.product.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * limit, take: limit }),
    db.product.count({ where }),
    db.product.findMany({ where: { workspaceId, category: { not: null } }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } }),
  ]);
  return { products, categories: categories.map((c) => c.category as string), pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function getProductOrThrow(workspaceId: string, id: string) {
  const product = await db.product.findFirst({ where: { id, workspaceId } });
  if (!product) throw new ApiError(404, "Product not found.");
  return product;
}

export async function createProduct(ctx: Pick<WorkspaceContext, "workspaceId" | "userId"> & { workspace: { currency: string } }, input: z.infer<typeof productInputSchema>) {
  const trackInventory = input.type === "SERVICE" ? false : Boolean(input.trackInventory);
  return db.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        ...input,
        trackInventory,
        stockQuantity: trackInventory ? input.stockQuantity ?? 0 : 0,
        lowStockThreshold: trackInventory ? input.lowStockThreshold ?? null : null,
        currency: input.currency ?? ctx.workspace.currency,
        workspaceId: ctx.workspaceId,
      },
    });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "PRODUCT_CREATED", type: "Product", id: product.id, details: { name: product.name } }, tx);
    return product;
  });
}

export async function updateProduct(ctx: WorkspaceContext, id: string, input: z.infer<typeof productUpdateSchema>) {
  const existing = await getProductOrThrow(ctx.workspaceId, id);
  const type = input.type ?? existing.type;
  const data: Prisma.ProductUpdateInput = { ...input };
  if (type === "SERVICE") Object.assign(data, { trackInventory: false, lowStockThreshold: null });
  const product = await db.$transaction(async (tx) => {
    const updated = await tx.product.update({ where: { id: existing.id }, data });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: input.status === "ARCHIVED" ? "PRODUCT_ARCHIVED" : "PRODUCT_UPDATED", type: "Product", id: existing.id }, tx);
    return updated;
  });
  await checkLowStock(ctx.workspaceId, existing, product);
  return product;
}

/** Adjusts stock by a signed delta (e.g. +20 received, -3 damaged). */
export async function adjustStock(ctx: WorkspaceContext, id: string, delta: number, reason: string) {
  const existing = await getProductOrThrow(ctx.workspaceId, id);
  if (!existing.trackInventory) throw new ApiError(400, "Inventory tracking is turned off for this item.");
  const product = await db.$transaction(async (tx) => {
    const updated = await tx.product.update({ where: { id }, data: { stockQuantity: { increment: delta } } });
    await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "STOCK_ADJUSTED", type: "Product", id, details: { delta, reason, newQuantity: updated.stockQuantity.toString() } }, tx);
    return updated;
  });
  await checkLowStock(ctx.workspaceId, existing, product);
  return product;
}

/** Emits product.low_stock only on the transition into the low-stock state. */
export async function checkLowStock(
  workspaceId: string,
  before: { trackInventory: boolean; stockQuantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal | null },
  after: { id: string; name: string; trackInventory: boolean; stockQuantity: Prisma.Decimal; lowStockThreshold: Prisma.Decimal | null },
) {
  if (!isLowStock(before) && isLowStock(after)) {
    await emitEvent(workspaceId, "product.low_stock", { productId: after.id, name: after.name, stockQuantity: Number(after.stockQuantity), threshold: Number(after.lowStockThreshold) });
    const { notifyRoles } = await import("./notifications");
    await notifyRoles(workspaceId, ["OWNER", "ADMIN", "MANAGER"], {
      type: "LOW_STOCK",
      title: `Low stock: ${after.name}`,
      body: `${after.name} has ${after.stockQuantity.toString()} left (alert level ${after.lowStockThreshold?.toString()}).`,
      link: `/dashboard/products?stock=low`,
    });
  }
}
