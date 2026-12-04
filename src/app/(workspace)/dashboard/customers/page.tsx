import Link from "next/link";
import { Search } from "lucide-react";
import { requirePageWorkspace } from "@/lib/auth/context";
import { customerListSchema, listCustomers } from "@/lib/services/customers";
import { formatDate, initials } from "@/lib/format";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { NewCustomerButton } from "@/components/crm/customer-form";

export const metadata = { title: "Customers" };

type SP = Record<string, string | undefined>;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const q = customerListSchema.parse({ ...sp, limit: 20 });
  const { customers, pagination } = await listCustomers(ctx.workspaceId, q);
  const filtered = Boolean(q.search || q.type || q.status !== "active");

  return (
    <>
      <PageHeader title="Customers" description="The people and businesses you work with." actions={<NewCustomerButton />} />
      <section className="card">
        <FilterForm>
          <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Search name, email, phone or company" aria-label="Search customers" /></label>
          <select name="type" className="select" defaultValue={q.type ?? ""} aria-label="Customer type"><option value="">All types</option><option value="INDIVIDUAL">Individuals</option><option value="BUSINESS">Businesses</option></select>
          <select name="status" className="select" defaultValue={q.status} aria-label="Status"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select>
          <select name="sort" className="select" defaultValue={q.sort} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option></select>
          <button className="btn btn-sm" type="submit">Search</button>
          {filtered && <Link href="/dashboard/customers" className="text-link">Clear</Link>}
        </FilterForm>
        {customers.length === 0 ? (
          <EmptyState title={filtered ? "No matching customers" : "No customers yet"} action={!filtered ? <NewCustomerButton label="Add your first customer" /> : undefined}>
            {filtered ? "Try a different search or filter." : "Add customers to keep contact details, documents and payment history in one place."}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Customer</th><th>Company</th><th>Phone</th><th>Last contacted</th><th>Added</th></tr></thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/dashboard/customers/${c.id}`} className="row-link primary-cell">
                        <span className="monogram">{initials(c.name)}</span>
                        <span><strong>{c.name}</strong><small>{c.email || "No email recorded"}</small></span>
                      </Link>
                    </td>
                    <td>{c.company || "—"}{c.archivedAt && <> <span className="badge">Archived</span></>}</td>
                    <td className="nowrap">{c.phone || "—"}</td>
                    <td className="muted">{c.lastContactedAt ? formatDate(c.lastContactedAt) : "—"}</td>
                    <td className="muted nowrap">{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...pagination} basePath="/dashboard/customers" params={sp} noun="customers" />
      </section>
    </>
  );
}
