import { notFound } from "next/navigation";
import { getSharedDocument } from "@/lib/services/share";
import { effectiveStatus } from "@/lib/services/documents";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { QuoteResponse } from "./respond";

export const metadata = { title: "Document", robots: { index: false, follow: false } };

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await getSharedDocument(token).catch(() => null);
  if (!doc) notFound();
  const status = effectiveStatus(doc);
  const w = doc.workspace;
  const kind = doc.type === "QUOTATION" ? "Quotation" : "Invoice";
  const balance = doc.total.minus(doc.amountPaid);
  return (
    <div className="share-page">
      <div className="row-between" style={{ marginBottom: 16 }}>
        <span className="small muted">{kind} from {w.name}</span>
        <a className="btn btn-primary" href={`/api/share/${token}/pdf`}>Download PDF</a>
      </div>
      {doc.type === "QUOTATION" && status === "SENT" && <QuoteResponse token={token} />}
      {["CANCELLED", "VOID"].includes(doc.status) && <div className="alert alert-warning" style={{ marginBottom: 16 }}>This {kind.toLowerCase()} has been cancelled.</div>}
      <article className="doc-paper">
        <div className="doc-head">
          <div><strong style={{ fontFamily: "var(--font-heading)", fontSize: 18 }}>{w.name}</strong><div className="small muted" style={{ whiteSpace: "pre-line", marginTop: 4 }}>{[w.address, [w.phone, w.email].filter(Boolean).join(" · "), w.website].filter(Boolean).join("\n")}</div></div>
          <div style={{ textAlign: "right" }}><h2>{kind.toUpperCase()}</h2><div className="muted small">{doc.number}</div><div style={{ marginTop: 6 }}><StatusBadge status={status} /></div></div>
        </div>
        <div className="doc-parties">
          <div><div className="overline" style={{ color: "var(--text-subtle)" }}>{doc.type === "QUOTATION" ? "Prepared for" : "Bill to"}</div><strong>{doc.customerName}</strong><div className="small muted" style={{ whiteSpace: "pre-line" }}>{[doc.customerAddress, doc.customerEmail, doc.customerPhone].filter(Boolean).join("\n")}</div></div>
          <dl className="dl" style={{ minWidth: 220 }}><div><dt>Date</dt><dd>{formatDate(doc.issueDate)}</dd></div><div><dt>{doc.type === "QUOTATION" ? "Valid until" : "Due"}</dt><dd>{formatDate(doc.dueDate)}</dd></div>{doc.title && <div><dt>Reference</dt><dd>{doc.title}</dd></div>}</dl>
        </div>
        <div className="table-wrap"><table className="table"><thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr></thead>
          <tbody>{doc.lineItems.map((l) => <tr key={l.id}><td style={{ whiteSpace: "pre-wrap" }}>{l.description}</td><td className="num">{formatNumber(l.quantity, 3)}</td><td className="num">{formatMoney(l.unitPrice, doc.currency)}</td><td className="num">{formatMoney(l.total, doc.currency)}</td></tr>)}</tbody></table></div>
        <div className="totals" style={{ marginTop: 18 }}>
          <div><span className="muted">Subtotal</span><span>{formatMoney(doc.subtotal, doc.currency)}</span></div>
          {doc.discountTotal.gt(0) && <div><span className="muted">Discount</span><span>− {formatMoney(doc.discountTotal, doc.currency)}</span></div>}
          <div><span className="muted">Tax</span><span>{formatMoney(doc.tax, doc.currency)}</span></div>
          <div className="grand"><span>Total</span><span>{formatMoney(doc.total, doc.currency)}</span></div>
          {doc.type === "INVOICE" && doc.amountPaid.gt(0) && <><div><span className="muted">Paid</span><span>{formatMoney(doc.amountPaid, doc.currency)}</span></div><div className="grand"><span>Balance due</span><span>{formatMoney(balance, doc.currency)}</span></div></>}
        </div>
        {doc.notes && <p className="small muted" style={{ whiteSpace: "pre-wrap", marginTop: 24 }}>{doc.notes}</p>}
        {doc.terms && <div style={{ marginTop: 16 }}><div className="overline" style={{ color: "var(--text-subtle)" }}>Terms</div><p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{doc.terms}</p></div>}
      </article>
      <p className="small subtle" style={{ textAlign: "center", marginTop: 20 }}>Shared securely via Business OS</p>
    </div>
  );
}
