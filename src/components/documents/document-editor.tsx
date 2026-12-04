"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { formatMoney, toDateInput } from "@/lib/format";
import { CustomerFormModal } from "@/components/crm/customer-form";

type Kind = "QUOTATION" | "INVOICE";
type ProductOption = { id: string; name: string; price: number; taxRate: number | null; currency: string; unit: string | null; description: string | null };
type Line = { key: number; productId: string; description: string; quantity: string; unitPrice: string; discountRate: string; taxRate: string };
export type EditorInitial = {
  id?: string; customerId?: string; title?: string | null; currency?: string; issueDate?: string; dueDate?: string | null; notes?: string | null; terms?: string | null;
  lines?: { productId: string | null; description: string; quantity: number; unitPrice: number; discountRate: number; taxRate: number }[];
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Mirrors the server's computeLine (discount before tax, rounding per step). The server recalculates authoritatively. */
function lineTotals(l: Line) {
  const q = Number(l.quantity) || 0, p = Number(l.unitPrice) || 0, d = Number(l.discountRate) || 0, t = Number(l.taxRate) || 0;
  const subtotal = round2(q * p);
  const discount = round2((subtotal * d) / 100);
  const tax = round2(((subtotal - discount) * t) / 100);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}

let keySeq = 1;
const emptyLine = (taxRate: number): Line => ({ key: keySeq++, productId: "", description: "", quantity: "1", unitPrice: "", discountRate: "0", taxRate: String(taxRate) });

export function DocumentEditor({ kind, customers, products, defaults, initial }: {
  kind: Kind;
  customers: { id: string; name: string }[];
  products: ProductOption[];
  defaults: { currency: string; taxRate: number; terms: string | null; validityDays: number };
  initial?: EditorInitial;
}) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const base = kind === "QUOTATION" ? "quotations" : "invoices";
  const [customerList, setCustomerList] = useState(customers);
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? defaults.currency);
  const [issueDate, setIssueDate] = useState(toDateInput(initial?.issueDate ?? new Date()));
  const [dueDate, setDueDate] = useState(toDateInput(initial?.dueDate ?? new Date(Date.now() + defaults.validityDays * 86_400_000)));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [terms, setTerms] = useState(initial?.terms ?? defaults.terms ?? "");
  const [lines, setLines] = useState<Line[]>(
    initial?.lines?.length
      ? initial.lines.map((l) => ({ key: keySeq++, productId: l.productId ?? "", description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), discountRate: String(l.discountRate), taxRate: String(l.taxRate) }))
      : [emptyLine(defaults.taxRate)],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newCustomer, setNewCustomer] = useState(false);

  const totals = useMemo(() => {
    const ls = lines.map(lineTotals);
    const sum = (k: "subtotal" | "discount" | "tax" | "total") => ls.reduce((a, l) => a + l[k], 0);
    return { subtotal: sum("subtotal"), discount: sum("discount"), tax: sum("tax"), total: sum("total") };
  }, [lines]);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickProduct = (key: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return update(key, { productId: "" });
    update(key, { productId, description: p.description ? `${p.name} — ${p.description}` : p.name, unitPrice: String(p.price), taxRate: String(p.taxRate ?? defaults.taxRate) });
    if (p.currency !== currency) toast(`${p.name} is priced in ${p.currency}; this document is in ${currency}. Check the price.`, "error");
  };

  async function save(finalize: boolean) {
    setError("");
    if (!customerId) return setError("Select a customer.");
    const valid = lines.filter((l) => l.description.trim());
    if (!valid.length) return setError("Add at least one line item with a description.");
    setBusy(true);
    try {
      const body = {
        customerId, title: title || null, currency, issueDate: issueDate ? new Date(`${issueDate}T12:00:00`).toISOString() : undefined,
        dueDate: dueDate ? new Date(`${dueDate}T12:00:00`).toISOString() : null, notes: notes || null, terms: terms || null,
        lines: valid.map((l) => ({ productId: l.productId || null, description: l.description.trim(), quantity: Number(l.quantity), unitPrice: Number(l.unitPrice || 0), discountRate: Number(l.discountRate || 0), taxRate: Number(l.taxRate || 0) })),
      };
      const doc = await api<{ id: string }>(editing ? `/api/${base}/${initial!.id}` : `/api/${base}`, { method: editing ? "PUT" : "POST", body });
      if (finalize) await api(`/api/${base}/${doc.id}/actions`, { body: { action: "finalize" } });
      toast(finalize ? (kind === "INVOICE" ? "Invoice issued." : "Quotation marked as sent.") : "Draft saved.");
      router.push(`/dashboard/${base}/${doc.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {error && <div className="alert-error" role="alert">{error}</div>}
      <section className="card"><div className="card-body form">
        <div className="form-row">
          <label className="field"><span>Customer <span className="required">*</span></span>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">Select a customer…</option>
                {customerList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button type="button" className="btn" onClick={() => setNewCustomer(true)}>New</button>
            </div>
          </label>
          <label className="field"><span>Reference / title</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={kind === "QUOTATION" ? "e.g. Office network installation" : "e.g. Website maintenance — May"} /></label>
        </div>
        <div className="form-row-3">
          <label className="field"><span>{kind === "QUOTATION" ? "Quotation date" : "Invoice date"}</span><input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></label>
          <label className="field"><span>{kind === "QUOTATION" ? "Valid until" : "Due date"}</span><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
          <label className="field"><span>Currency</span><select value={currency} onChange={(e) => setCurrency(e.target.value)}>{["UGX", "USD", "KES", "TZS", "RWF", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
      </div></section>

      <section className="card">
        <div className="card-header"><h2>Line items</h2><span className="small subtle">Discounts apply before tax.</span></div>
        <div className="card-body table-wrap">
          <table className="line-items">
            <thead><tr><th style={{ minWidth: 260 }}>Item / description</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 130 }}>Unit price</th><th style={{ width: 80 }}>Disc %</th><th style={{ width: 80 }}>Tax %</th><th style={{ width: 130, textAlign: "right" }}>Amount</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <td>
                    {products.length > 0 && (
                      <select value={l.productId} onChange={(e) => pickProduct(l.key, e.target.value)} aria-label="Product" style={{ marginBottom: 6 }}>
                        <option value="">Custom item</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    )}
                    <input value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} placeholder="Description" maxLength={500} aria-label="Description" />
                  </td>
                  <td><input type="number" min="0" step="any" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} aria-label="Quantity" /></td>
                  <td><input type="number" min="0" step="any" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} aria-label="Unit price" /></td>
                  <td><input type="number" min="0" max="100" step="any" value={l.discountRate} onChange={(e) => update(l.key, { discountRate: e.target.value })} aria-label="Discount percent" /></td>
                  <td><input type="number" min="0" max="100" step="any" value={l.taxRate} onChange={(e) => update(l.key, { taxRate: e.target.value })} aria-label="Tax percent" /></td>
                  <td className="num" style={{ paddingTop: products.length ? 52 : 14 }}>{formatMoney(lineTotals(l).total, currency)}</td>
                  <td><button type="button" className="icon-button" style={{ marginTop: products.length ? 40 : 1 }} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} aria-label="Remove line" disabled={lines.length === 1}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setLines((ls) => [...ls, emptyLine(defaults.taxRate)])}><Plus size={14} /> Add line</button>
          <div className="totals" style={{ marginTop: 16 }}>
            <div><span className="muted">Subtotal</span><span>{formatMoney(totals.subtotal, currency)}</span></div>
            {totals.discount > 0 && <div><span className="muted">Discount</span><span>− {formatMoney(totals.discount, currency)}</span></div>}
            <div><span className="muted">Tax</span><span>{formatMoney(totals.tax, currency)}</span></div>
            <div className="grand"><span>Total</span><span>{formatMoney(totals.total, currency)}</span></div>
          </div>
        </div>
      </section>

      <section className="card"><div className="card-body form">
        <label className="field"><span>Notes to customer</span><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} /></label>
        <label className="field"><span>Terms & conditions</span><textarea rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={4000} placeholder="Payment terms, delivery, validity…" /></label>
      </div></section>

      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn" onClick={() => router.back()} disabled={busy}>Cancel</button>
        <button type="button" className="btn" onClick={() => save(false)} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button>
        <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={busy}>{kind === "INVOICE" ? "Save & issue" : "Save & mark as sent"}</button>
      </div>
      <CustomerFormModal open={newCustomer} onClose={() => setNewCustomer(false)} onSaved={(c) => { setCustomerList((l) => [...l, c].sort((a, b) => a.name.localeCompare(b.name))); setCustomerId(c.id); }} />
    </div>
  );
}
