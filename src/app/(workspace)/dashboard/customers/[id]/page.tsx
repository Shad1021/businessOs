import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/http/errors";
import { getCustomerProfile } from "@/lib/services/customers";
import { withAuthors } from "@/lib/services/activity";
import { effectiveStatus } from "@/lib/services/documents";
import { METHOD_LABEL } from "@/lib/services/payments";
import { formatDate, formatMoney, relativeTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { EditCustomerButton } from "@/components/crm/customer-form";
import { NoteComposer } from "@/components/crm/note-composer";

export default async function CustomerProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requirePageWorkspace();
  const { id } = await params;
  const { tab = "activity" } = await searchParams;
  const profile = await getCustomerProfile(ctx.workspaceId, id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const { customer, documents, payments, balances, conversations } = profile;
  const activities = await withAuthors(profile.activities);
  const quotes = documents.filter((d) => d.type === "QUOTATION");
  const invoices = documents.filter((d) => d.type === "INVOICE");
  const tabs = [
    { key: "activity", label: "Activity & notes" },
    { key: "invoices", label: `Invoices (${invoices.length})` },
    { key: "quotations", label: `Quotations (${quotes.length})` },
    { key: "payments", label: `Payments (${payments.length})` },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Customers", href: "/dashboard/customers" }, { label: customer.name }]}
        title={customer.name}
        description={<>{customer.type === "BUSINESS" ? "Business" : "Individual"}{customer.company ? ` · ${customer.company}` : ""} · Customer since {formatDate(customer.createdAt)} {customer.archivedAt && <span className="badge">Archived</span>}</>}
        actions={<>
          <EditCustomerButton customer={customer} />
          {can(ctx.role, "customers.archive") && (customer.archivedAt
            ? <ActionButton url={`/api/crm/customers/${customer.id}`} method="PATCH" body={{ archived: false }} success="Customer restored.">Restore</ActionButton>
            : <ActionButton url={`/api/crm/customers/${customer.id}`} method="PATCH" body={{ archived: true }} confirm="Archive this customer? Their documents and payment history are kept." success="Customer archived." className="btn btn-danger">Archive</ActionButton>)}
          <Link href={`/dashboard/quotations/new?customerId=${customer.id}`} className="btn"><Plus size={15} /> Quotation</Link>
          <Link href={`/dashboard/invoices/new?customerId=${customer.id}`} className="btn btn-primary"><Plus size={15} /> Invoice</Link>
        </>}
      />
      <div className="layout-main-aside">
        <div>
          <nav className="tabs" aria-label="Customer sections">
            {tabs.map((t) => <Link key={t.key} href={`?tab=${t.key}`} className={tab === t.key ? "active" : ""} scroll={false}>{t.label}</Link>)}
          </nav>
          {tab === "activity" && (
            <div className="stack">
              <section className="card"><div className="card-body">
                <NoteComposer url={`/api/crm/customers/${customer.id}/contact`} field="channel" placeholder="Add a note or log a call, meeting or message…"
                  modes={[{ value: "NOTE", label: "Internal note" }, { value: "CALL", label: "Logged call" }, { value: "MEETING", label: "Meeting" }, { value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }, { value: "SMS", label: "SMS" }]} />
              </div></section>
              <section className="card">
                {activities.length ? (
                  <ul className="timeline" style={{ padding: "0 18px" }}>
                    {activities.map((a) => (
                      <li key={a.id}><span className={`tl-dot${a.type === "NOTE" || a.type.startsWith("CONTACT") ? " note" : ""}`} /><div><p>{a.body}</p><small>{a.type.startsWith("CONTACT_") ? `${a.type.replace("CONTACT_", "").toLowerCase()} · ` : ""}{a.authorName} · {relativeTime(a.createdAt)}</small></div></li>
                    ))}
                  </ul>
                ) : <div className="card-body muted small">No activity yet.</div>}
              </section>
            </div>
          )}
          {(tab === "invoices" || tab === "quotations") && (
            <section className="card">
              {(tab === "invoices" ? invoices : quotes).length ? (
                <div className="table-wrap"><table className="table"><thead><tr><th>Number</th><th>Date</th><th>Status</th><th className="num">Total</th>{tab === "invoices" && <th className="num">Balance</th>}</tr></thead><tbody>
                  {(tab === "invoices" ? invoices : quotes).map((d) => (
                    <tr key={d.id}>
                      <td><Link className="row-link" href={`/dashboard/${tab}/${d.id}`}><strong>{d.status === "DRAFT" ? "Draft" : d.number}</strong></Link></td>
                      <td className="muted">{formatDate(d.issueDate)}</td>
                      <td><StatusBadge status={effectiveStatus(d)} /></td>
                      <td className="num">{formatMoney(d.total, d.currency)}</td>
                      {tab === "invoices" && <td className="num">{formatMoney(d.total.minus(d.amountPaid), d.currency)}</td>}
                    </tr>
                  ))}
                </tbody></table></div>
              ) : <div className="card-body muted small">No {tab} for this customer yet.</div>}
            </section>
          )}
          {tab === "payments" && (
            <section className="card">
              {payments.length ? (
                <div className="table-wrap"><table className="table"><thead><tr><th>Receipt</th><th>Date</th><th>Method</th><th>Invoice</th><th className="num">Amount</th></tr></thead><tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td><a className="row-link" href={`/api/payments/${p.id}/receipt?inline=1`} target="_blank" rel="noreferrer"><strong>{p.receiptNumber}</strong></a> {p.status === "VOIDED" && <span className="badge">Voided</span>}</td>
                      <td className="muted">{formatDate(p.paidAt)}</td>
                      <td>{METHOD_LABEL[p.method]}</td>
                      <td>{p.invoice ? <Link href={`/dashboard/invoices/${p.invoice.id}`}>{p.invoice.number}</Link> : "—"}</td>
                      <td className="num">{formatMoney(p.amount, p.currency)}</td>
                    </tr>
                  ))}
                </tbody></table></div>
              ) : <div className="card-body muted small">No payments recorded for this customer.</div>}
            </section>
          )}
        </div>
        <aside className="stack">
          <section className="card">
            <div className="card-header"><h3>Balance</h3></div>
            <div className="card-body">
              {balances.length ? balances.map((b) => (
                <dl className="dl" key={b.currency}>
                  <div><dt>Invoiced</dt><dd className="num" style={{ textAlign: "left" }}>{formatMoney(b.invoiced, b.currency)}</dd></div>
                  <div><dt>Paid</dt><dd>{formatMoney(b.paid, b.currency)}</dd></div>
                  <div><dt>Outstanding</dt><dd><strong>{formatMoney(b.outstanding, b.currency)}</strong></dd></div>
                </dl>
              )) : <p className="muted small" style={{ margin: 0 }}>No issued invoices yet.</p>}
            </div>
          </section>
          <section className="card">
            <div className="card-header"><h3>Details</h3></div>
            <div className="card-body">
              <dl className="dl">
                <div><dt>Email</dt><dd>{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : "—"}</dd></div>
                <div><dt>Phone</dt><dd>{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : "—"}</dd></div>
                <div><dt>Address</dt><dd>{customer.address || "—"}</dd></div>
                <div><dt>Tax ID</dt><dd>{customer.taxId || "—"}</dd></div>
                <div><dt>Last contacted</dt><dd>{customer.lastContactedAt ? formatDate(customer.lastContactedAt) : "—"}</dd></div>
                {customer.notes && <div><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{customer.notes}</dd></div>}
              </dl>
            </div>
          </section>
          {conversations.length > 0 && (
            <section className="card">
              <div className="card-header"><h3>Conversations</h3></div>
              <ul className="list">{conversations.map((c) => <li key={c.id}><Link href={`/dashboard/inbox?c=${c.id}`}>{c.channel === "WHATSAPP" ? "WhatsApp" : "Website chat"}</Link><StatusBadge status={c.status} /></li>)}</ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
