import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { db } from "@/lib/db/prisma";
import type { WorkspaceContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { documentListSchema, effectiveStatus, listDocuments, type DocKind } from "@/lib/services/documents";
import { METHOD_LABEL } from "@/lib/services/payments";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { appUrl } from "@/lib/request";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { DocumentActions } from "./document-actions";
import { RecordPaymentButton } from "./payment-form";

const META = {
  QUOTATION: { base: "quotations", title: "Quotations", one: "quotation", description: "Price proposals you send to customers.", statuses: ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"] },
  INVOICE: { base: "invoices", title: "Invoices", one: "invoice", description: "Bills you issue and the payments received against them.", statuses: ["DRAFT", "OPEN", "OVERDUE", "PARTIALLY_PAID", "PAID", "CANCELLED"] },
} as const;

export async function DocumentListPage({ ctx, kind, sp }: { ctx: WorkspaceContext; kind: DocKind; sp: Record<string, string | undefined> }) {
  const m = META[kind];
  const q = documentListSchema.parse(sp);
  const { documents, pagination } = await listDocuments(ctx.workspaceId, kind, q);
  const filtered = Boolean(q.search || q.status || q.from || q.to);
  return (
    <>
      <PageHeader title={m.title} description={m.description} actions={<Link href={`/dashboard/${m.base}/new`} className="btn btn-primary"><Plus size={15} /> New {m.one}</Link>} />
      <section className="card">
        <FilterForm>
          <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={q.search ?? ""} placeholder="Number, customer or reference" aria-label={`Search ${m.title.toLowerCase()}`} /></label>
          <select name="status" className="select" defaultValue={q.status ?? ""} aria-label="Status"><option value="">All statuses</option>{m.statuses.map((s) => <option key={s} value={s}>{s === "OPEN" ? "Unpaid (open)" : s.charAt(0) + s.slice(1).toLowerCase().replace("_", " ")}</option>)}</select>
          <input type="date" name="from" className="input" defaultValue={sp.from ?? ""} aria-label="From date" />
          <input type="date" name="to" className="input" defaultValue={sp.to ?? ""} aria-label="To date" />
          {filtered && <Link href={`/dashboard/${m.base}`} className="text-link">Clear</Link>}
        </FilterForm>
        {documents.length === 0 ? (
          <EmptyState title={filtered ? `No matching ${m.title.toLowerCase()}` : `No ${m.title.toLowerCase()} yet`} action={!filtered ? <Link className="btn btn-primary" href={`/dashboard/${m.base}/new`}>Create {m.one}</Link> : undefined}>
            {filtered ? "Try different filters." : kind === "INVOICE" ? "Create an invoice, issue it, and record payments as they come in." : "Create a quotation and send it to your customer as a PDF or secure link."}
          </EmptyState>
        ) : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>{kind === "INVOICE" ? "Due" : "Valid until"}</th><th>Status</th><th className="num">Total</th>{kind === "INVOICE" && <th className="num">Balance</th>}</tr></thead>
            <tbody>{documents.map((d) => (
              <tr key={d.id}>
                <td><Link className="row-link" href={`/dashboard/${m.base}/${d.id}`}><strong>{d.status === "DRAFT" ? "Draft" : d.number}</strong></Link>{d.title && <span className="cell-sub">{d.title}</span>}</td>
                <td>{d.customerName ?? "—"}</td>
                <td className="muted nowrap">{formatDate(d.issueDate)}</td>
                <td className="muted nowrap">{formatDate(d.dueDate)}</td>
                <td><StatusBadge status={d.status} /></td>
                <td className="num">{formatMoney(d.total, d.currency)}</td>
                {kind === "INVOICE" && <td className="num">{["CANCELLED", "DRAFT"].includes(d.status) ? "—" : formatMoney(d.balance, d.currency)}</td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination {...pagination} basePath={`/dashboard/${m.base}`} params={sp} noun={m.title.toLowerCase()} />
      </section>
    </>
  );
}

export async function DocumentDetailPage({ ctx, kind, id }: { ctx: WorkspaceContext; kind: DocKind; id: string }) {
  const m = META[kind];
  const doc = await db.businessDocument.findFirst({
    where: { id, workspaceId: ctx.workspaceId, type: kind },
    include: { lineItems: { orderBy: { position: "asc" } }, payments: { orderBy: { paidAt: "desc" } }, workspace: true },
  });
  if (!doc) notFound();
  const status = effectiveStatus(doc);
  const balance = doc.total.minus(doc.amountPaid);
  const [convertedInvoice, sourceQuote] = await Promise.all([
    kind === "QUOTATION" ? db.businessDocument.findFirst({ where: { workspaceId: ctx.workspaceId, sourceQuotationId: doc.id, status: { notIn: ["CANCELLED", "VOID"] } }, select: { id: true } }) : null,
    doc.sourceQuotationId ? db.businessDocument.findFirst({ where: { id: doc.sourceQuotationId, workspaceId: ctx.workspaceId }, select: { id: true, number: true } }) : null,
  ]);
  const w = doc.workspace;
  return (
    <>
      <PageHeader
        crumbs={[{ label: m.title, href: `/dashboard/${m.base}` }, { label: doc.status === "DRAFT" ? "Draft" : doc.number }]}
        title={`${kind === "QUOTATION" ? "Quotation" : "Invoice"} ${doc.status === "DRAFT" ? "(draft)" : doc.number}`}
        description={<><StatusBadge status={status} /> {doc.customerName && <> · {doc.customerId ? <Link href={`/dashboard/customers/${doc.customerId}`}>{doc.customerName}</Link> : doc.customerName}</>}{sourceQuote && <> · from quotation <Link href={`/dashboard/quotations/${sourceQuote.id}`}>{sourceQuote.number}</Link></>}</>}
        actions={<>
          <DocumentActions kind={kind} id={doc.id} status={status === "OVERDUE" || status === "EXPIRED" ? doc.status : status} shareUrl={doc.shareToken ? appUrl(`/share/${doc.shareToken}`) : null} hasEmail={Boolean(doc.customerEmail)} canCancel={can(ctx.role, "documents.cancel")} convertedInvoiceId={convertedInvoice?.id} />
          {kind === "INVOICE" && can(ctx.role, "payments.record") && ["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE"].includes(doc.status) && (
            <RecordPaymentButton currency={doc.currency} invoice={{ id: doc.id, number: doc.number, customerName: doc.customerName, balance: Number(balance), currency: doc.currency }} />
          )}
        </>}
      />
      <div className="layout-main-aside">
        <article className="doc-paper" aria-label="Document preview">
          <div className="doc-head">
            <div>
              <strong style={{ fontFamily: "var(--font-heading)", fontSize: 17 }}>{w.name}</strong>
              <div className="small muted" style={{ marginTop: 4, whiteSpace: "pre-line" }}>{[w.address, [w.phone, w.email].filter(Boolean).join(" · "), w.taxId ? `TIN ${w.taxId}` : ""].filter(Boolean).join("\n")}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <h2>{kind === "QUOTATION" ? "QUOTATION" : "INVOICE"}</h2>
              <div className="muted small">{doc.status === "DRAFT" ? "Draft — number assigned when issued" : doc.number}</div>
            </div>
          </div>
          <div className="doc-parties">
            <div>
              <div className="overline" style={{ color: "var(--text-subtle)" }}>{kind === "QUOTATION" ? "Prepared for" : "Bill to"}</div>
              <strong>{doc.customerName}</strong>
              <div className="small muted" style={{ whiteSpace: "pre-line" }}>{[doc.customerAddress, doc.customerEmail, doc.customerPhone].filter(Boolean).join("\n")}</div>
            </div>
            <dl className="dl" style={{ minWidth: 220 }}>
              <div><dt>Date</dt><dd>{formatDate(doc.issueDate)}</dd></div>
              <div><dt>{kind === "QUOTATION" ? "Valid until" : "Due date"}</dt><dd>{formatDate(doc.dueDate)}</dd></div>
              {doc.title && <div><dt>Reference</dt><dd>{doc.title}</dd></div>}
            </dl>
          </div>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Disc.</th><th className="num">Tax</th><th className="num">Amount</th></tr></thead>
            <tbody>{doc.lineItems.map((l) => (
              <tr key={l.id}><td style={{ whiteSpace: "pre-wrap" }}>{l.description}</td><td className="num">{formatNumber(l.quantity, 3)}</td><td className="num">{formatMoney(l.unitPrice, doc.currency)}</td><td className="num">{Number(l.discountRate) ? `${formatNumber(l.discountRate, 2)}%` : "—"}</td><td className="num">{Number(l.taxRate) ? `${formatNumber(l.taxRate, 2)}%` : "—"}</td><td className="num">{formatMoney(l.total, doc.currency)}</td></tr>
            ))}</tbody>
          </table></div>
          <div className="totals" style={{ marginTop: 18 }}>
            <div><span className="muted">Subtotal</span><span>{formatMoney(doc.subtotal, doc.currency)}</span></div>
            {doc.discountTotal.gt(0) && <div><span className="muted">Discount</span><span>− {formatMoney(doc.discountTotal, doc.currency)}</span></div>}
            <div><span className="muted">Tax</span><span>{formatMoney(doc.tax, doc.currency)}</span></div>
            <div className="grand"><span>Total</span><span>{formatMoney(doc.total, doc.currency)}</span></div>
            {kind === "INVOICE" && doc.amountPaid.gt(0) && <><div><span className="muted">Paid</span><span>{formatMoney(doc.amountPaid, doc.currency)}</span></div><div className="grand"><span>Balance due</span><span>{formatMoney(balance, doc.currency)}</span></div></>}
          </div>
          {doc.notes && <div style={{ marginTop: 24 }}><div className="overline" style={{ color: "var(--text-subtle)" }}>Notes</div><p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{doc.notes}</p></div>}
          {doc.terms && <div style={{ marginTop: 16 }}><div className="overline" style={{ color: "var(--text-subtle)" }}>Terms</div><p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{doc.terms}</p></div>}
        </article>
        <aside className="stack">
          {kind === "INVOICE" && (
            <section className="card">
              <div className="card-header"><h3>Payments</h3></div>
              {doc.payments.length ? (
                <ul className="list">{doc.payments.map((p) => (
                  <li key={p.id} style={{ alignItems: "flex-start" }}>
                    <div><a href={`/api/payments/${p.id}/receipt?inline=1`} target="_blank" rel="noreferrer"><strong>{p.receiptNumber}</strong></a><div className="small subtle">{formatDate(p.paidAt)} · {METHOD_LABEL[p.method]}{p.reference ? ` · ${p.reference}` : ""}</div>{p.status === "VOIDED" && <span className="badge">Voided</span>}</div>
                    <div style={{ textAlign: "right" }}><span className="num">{formatMoney(p.amount, p.currency)}</span>
                      {p.status === "RECORDED" && can(ctx.role, "payments.void") && <div><VoidLink id={p.id} /></div>}
                    </div>
                  </li>
                ))}</ul>
              ) : <div className="card-body small muted">No payments recorded yet.</div>}
            </section>
          )}
          <section className="card">
            <div className="card-header"><h3>History</h3></div>
            <div className="card-body"><dl className="dl">
              <div><dt>Created</dt><dd>{formatDate(doc.createdAt)}</dd></div>
              {doc.sentAt && <div><dt>Emailed</dt><dd>{formatDate(doc.sentAt)}</dd></div>}
              {doc.respondedAt && <div><dt>Customer response</dt><dd>{formatDate(doc.respondedAt)}</dd></div>}
              {doc.cancelledAt && <div><dt>Cancelled</dt><dd>{formatDate(doc.cancelledAt)}</dd></div>}
            </dl></div>
          </section>
        </aside>
      </div>
    </>
  );
}

function VoidLink({ id }: { id: string }) {
  return <ActionButton url={`/api/payments/${id}/void`} body={{ reason: "Voided from invoice page" }} className="text-link" confirm="Void this payment? The invoice balance will be restored." success="Payment voided.">Void</ActionButton>;
}
