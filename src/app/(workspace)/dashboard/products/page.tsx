import Link from "next/link";
import { Search } from "lucide-react";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { isLowStock, listProducts, productListSchema } from "@/lib/services/products";
import { formatMoney, formatNumber } from "@/lib/format";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { ActionButton } from "@/components/ui/action-button";
import { ProductButton, StockButton } from "@/components/products/product-form";

export const metadata = { title: "Products & services" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const q = productListSchema.parse(sp);
  const { products, categories, pagination } = await listProducts(ctx.workspaceId, q);
  const canEdit = can(ctx.role, "products.write");
  const filtered = Boolean(q.search || q.type || q.category || q.stock || q.status !== "ACTIVE");

  return (
    <>
      <PageHeader title="Products & services" description="Your catalogue, prices and stock levels — used when creating quotations and invoices." actions={canEdit ? <ProductButton currency={ctx.workspace.currency} categories={categories} /> : undefined} />
      <section className="card">
        <FilterForm>
          <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Search name, SKU or description" aria-label="Search products" /></label>
          <select name="type" className="select" defaultValue={q.type ?? ""} aria-label="Type"><option value="">Products & services</option><option value="PRODUCT">Products</option><option value="SERVICE">Services</option></select>
          {categories.length > 0 && <select name="category" className="select" defaultValue={q.category ?? ""} aria-label="Category"><option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>}
          <select name="stock" className="select" defaultValue={q.stock ?? ""} aria-label="Stock"><option value="">Any stock level</option><option value="low">Low stock</option></select>
          <select name="status" className="select" defaultValue={q.status} aria-label="Status"><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option><option value="all">All</option></select>
          {filtered && <Link href="/dashboard/products" className="text-link">Clear</Link>}
        </FilterForm>
        {products.length === 0 ? (
          <EmptyState title={filtered ? "No matching items" : "Your catalogue is empty"} action={!filtered && canEdit ? <ProductButton currency={ctx.workspace.currency} categories={categories} label="Add your first item" /> : undefined}>
            {filtered ? "Try different filters." : "Add the products and services you sell so you can add them to documents in one click."}
          </EmptyState>
        ) : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Item</th><th>Category</th><th className="num">Price</th><th className="num">Cost</th><th className="num">Stock</th><th /></tr></thead>
            <tbody>
              {products.map((p) => {
                const low = isLowStock(p);
                return (
                  <tr key={p.id}>
                    <td><strong className="cell-title">{p.name}</strong><span className="cell-sub">{p.type === "SERVICE" ? "Service" : "Product"}{p.sku ? ` · ${p.sku}` : ""}{p.status === "ARCHIVED" ? " · Archived" : ""}</span></td>
                    <td className="muted">{p.category ?? "—"}</td>
                    <td className="num">{formatMoney(p.price, p.currency)}{p.unit ? <span className="subtle"> / {p.unit}</span> : null}</td>
                    <td className="num muted">{p.costPrice ? formatMoney(p.costPrice, p.currency) : "—"}</td>
                    <td className="num">{p.trackInventory ? <span className={low ? "badge badge-danger" : ""}>{formatNumber(p.stockQuantity, 3)}{low ? " · low" : ""}</span> : <span className="subtle">—</span>}</td>
                    <td className="num">
                      {canEdit && (
                        <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                          {p.trackInventory && <StockButton id={p.id} name={p.name} unit={p.unit} />}
                          <ProductButton currency={ctx.workspace.currency} categories={categories}
                            initial={{ ...p, price: Number(p.price), costPrice: p.costPrice ? Number(p.costPrice) : null, taxRate: p.taxRate ? Number(p.taxRate) : null, stockQuantity: Number(p.stockQuantity), lowStockThreshold: p.lowStockThreshold ? Number(p.lowStockThreshold) : null }} />
                          {p.status === "ACTIVE"
                            ? <ActionButton url={`/api/products/${p.id}`} method="DELETE" className="btn btn-sm btn-ghost" confirm={`Archive ${p.name}? It stays on existing documents.`} success="Item archived.">Archive</ActionButton>
                            : <ActionButton url={`/api/products/${p.id}`} method="PATCH" body={{ status: "ACTIVE" }} className="btn btn-sm btn-ghost" success="Item restored.">Restore</ActionButton>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
        <Pagination {...pagination} basePath="/dashboard/products" params={sp} noun="items" />
      </section>
    </>
  );
}
