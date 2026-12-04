import Link from "next/link";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { formatMoney } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requirePageWorkspace();
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const ws = ctx.workspaceId;
  const ci = { contains: q, mode: "insensitive" as const };
  const [customers, leads, documents, products] = q.length < 2 ? [[], [], [], []] : await Promise.all([
    db.customer.findMany({ where: { workspaceId: ws, OR: [{ name: ci }, { email: ci }, { company: ci }, { phone: { contains: q } }] }, take: 10 }),
    db.lead.findMany({ where: { workspaceId: ws, OR: [{ name: ci }, { email: ci }, { company: ci }] }, take: 10 }),
    db.businessDocument.findMany({ where: { workspaceId: ws, type: { in: ["QUOTATION", "INVOICE"] }, OR: [{ number: ci }, { customerName: ci }, { title: ci }] }, take: 10 }),
    db.product.findMany({ where: { workspaceId: ws, OR: [{ name: ci }, { sku: ci }] }, take: 10 }),
  ]);
  const none = !customers.length && !leads.length && !documents.length && !products.length;
  return (
    <>
      <PageHeader title="Search" description={q ? `Results for “${q}”` : "Search across customers, leads, documents and products."} />
      <form className="row" style={{ marginBottom: 20 }}><input className="input" name="q" defaultValue={q} style={{ maxWidth: 420 }} placeholder="Search…" aria-label="Search" autoFocus /><button className="btn btn-primary">Search</button></form>
      {q.length >= 2 && none && <section className="card"><EmptyState title="No results">Try another name, number or email.</EmptyState></section>}
      <div className="grid-2">
        {customers.length > 0 && <section className="card"><div className="card-header"><h3>Customers</h3></div><ul className="list">{customers.map((c) => <li key={c.id}><Link href={`/dashboard/customers/${c.id}`}>{c.name}</Link><span className="small subtle">{c.company ?? c.email ?? ""}</span></li>)}</ul></section>}
        {leads.length > 0 && <section className="card"><div className="card-header"><h3>Leads</h3></div><ul className="list">{leads.map((l) => <li key={l.id}><Link href={`/dashboard/leads/${l.id}`}>{l.name}</Link><StatusBadge status={l.status} /></li>)}</ul></section>}
        {documents.length > 0 && <section className="card"><div className="card-header"><h3>Quotations & invoices</h3></div><ul className="list">{documents.map((d) => <li key={d.id}><Link href={`/dashboard/${d.type === "INVOICE" ? "invoices" : "quotations"}/${d.id}`}>{d.status === "DRAFT" ? "Draft" : d.number} · {d.customerName}</Link><span className="small">{formatMoney(d.total, d.currency)}</span></li>)}</ul></section>}
        {products.length > 0 && <section className="card"><div className="card-header"><h3>Products & services</h3></div><ul className="list">{products.map((p) => <li key={p.id}><Link href={`/dashboard/products?search=${encodeURIComponent(p.name)}`}>{p.name}</Link><span className="small">{formatMoney(p.price, p.currency)}</span></li>)}</ul></section>}
      </div>
    </>
  );
}
