import { db } from "@/lib/db/prisma";

export async function editorData(workspaceId: string) {
  const [workspace, customers, products] = await Promise.all([
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId } }),
    db.customer.findMany({ where: { workspaceId, archivedAt: null }, orderBy: { name: "asc" }, take: 2000, select: { id: true, name: true, company: true, type: true } }),
    db.product.findMany({ where: { workspaceId, status: "ACTIVE" }, orderBy: { name: "asc" }, take: 2000 }),
  ]);
  return {
    customers: customers.map((c) => ({ id: c.id, name: c.type === "BUSINESS" && c.company ? `${c.company} (${c.name})` : c.company ? `${c.name} — ${c.company}` : c.name })),
    products: products.map((p) => ({ id: p.id, name: p.name, description: p.description, price: Number(p.price), taxRate: p.taxRate ? Number(p.taxRate) : null, currency: p.currency, unit: p.unit })),
    defaults: { currency: workspace.currency, taxRate: Number(workspace.defaultTaxRate), terms: workspace.paymentTerms, validityDays: 14 },
  };
}
