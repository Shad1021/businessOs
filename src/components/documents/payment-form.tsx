"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { formatMoney, toDateInput } from "@/lib/format";

export const METHODS = [["CASH", "Cash"], ["MOBILE_MONEY", "Mobile money"], ["BANK_TRANSFER", "Bank transfer"], ["CARD", "Card"], ["CHEQUE", "Cheque"], ["OTHER", "Other"]] as const;

type InvoiceOpt = { id: string; number: string; customerName: string | null; balance: number; currency: string };

export function RecordPaymentButton({ invoice, invoices, customers, currency, label = "Record payment", className = "btn btn-primary" }: {
  invoice?: InvoiceOpt; invoices?: InvoiceOpt[]; customers?: { id: string; name: string }[]; currency: string; label?: string; className?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invoiceId, setInvoiceId] = useState(invoice?.id ?? "");
  const selected = invoice ?? invoices?.find((i) => i.id === invoiceId);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{!invoice && <Plus size={15} />} {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} busy={busy} title="Record a payment" description="Record money you have received. This does not charge the customer or confirm payment with any provider.">
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const v = formValues(e.currentTarget);
          setBusy(true); setError("");
          try {
            const payment = await api<{ id: string; receiptNumber: string }>("/api/payments", { body: {
              invoiceId: selected?.id ?? null, customerId: selected ? null : v.customerId ?? null, amount: Number(v.amount), currency: selected?.currency ?? v.currency ?? currency,
              method: v.method, paidAt: v.paidAt ? new Date(`${v.paidAt}T12:00:00`).toISOString() : undefined, reference: v.reference ?? null, notes: v.notes ?? null,
            } });
            toast(`Payment recorded. Receipt ${payment.receiptNumber}.`);
            setOpen(false);
            router.refresh();
          } catch (err) { setError(err instanceof Error ? err.message : "Could not record the payment."); } finally { setBusy(false); }
        }}>
          {error && <div className="alert-error" role="alert">{error}</div>}
          {!invoice && invoices && (
            <label className="field"><span>Invoice</span>
              <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
                <option value="">Not linked to an invoice</option>
                {invoices.map((i) => <option key={i.id} value={i.id}>{i.number} — {i.customerName ?? "Customer"} — {formatMoney(i.balance, i.currency)} due</option>)}
              </select>
            </label>
          )}
          {!selected && customers && (
            <label className="field"><span>Customer</span><select name="customerId" defaultValue=""><option value="">No customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          )}
          {selected && <div className="alert alert-info">Balance due on {selected.number}: <strong>{formatMoney(selected.balance, selected.currency)}</strong></div>}
          <div className="form-row">
            <label className="field"><span>Amount ({selected?.currency ?? currency}) <span className="required">*</span></span><input name="amount" type="number" min="0.01" step="any" required defaultValue={selected ? selected.balance : ""} key={selected?.id ?? "none"} /></label>
            <label className="field"><span>Date received</span><input name="paidAt" type="date" defaultValue={toDateInput(new Date())} max={toDateInput(new Date())} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Method</span><select name="method" defaultValue="MOBILE_MONEY">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="field"><span>Reference</span><input name="reference" maxLength={120} placeholder="Transaction ID, cheque no…" /></label>
          </div>
          {!selected && <label className="field"><span>Currency</span><input name="currency" maxLength={3} defaultValue={currency} /></label>}
          <label className="field"><span>Notes</span><textarea name="notes" rows={2} maxLength={2000} /></label>
          <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Recording…" : "Record payment"}</button></div>
        </form>
      </Modal>
    </>
  );
}
