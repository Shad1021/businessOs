"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export type CustomerFormValues = { id?: string; type?: string; name?: string; email?: string | null; phone?: string | null; company?: string | null; address?: string | null; taxId?: string | null; notes?: string | null };

export function CustomerFormModal({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: CustomerFormValues; onSaved?: (c: { id: string; name: string }) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editing = Boolean(initial?.id);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const v = formValues(e.currentTarget);
    const body = { type: v.type, name: v.name, email: v.email ?? "", phone: v.phone ?? null, company: v.company ?? null, address: v.address ?? null, taxId: v.taxId ?? null, notes: v.notes ?? null };
    try {
      const saved = await api<{ id: string; name: string }>(editing ? `/api/crm/customers/${initial!.id}` : "/api/crm/customers", { method: editing ? "PATCH" : "POST", body });
      toast(editing ? "Customer updated." : "Customer added.");
      onClose();
      onSaved?.(saved);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the customer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} busy={busy} title={editing ? "Edit customer" : "Add a customer"} description="Contact details are used on quotations, invoices and receipts.">
      <form id="customer-form" className="form" onSubmit={submit}>
        {error && <div className="alert-error" role="alert">{error}</div>}
        <div className="form-row">
          <label className="field"><span>Customer type</span>
            <select name="type" defaultValue={initial?.type ?? "INDIVIDUAL"}><option value="INDIVIDUAL">Individual</option><option value="BUSINESS">Business</option></select>
          </label>
          <label className="field"><span>Name <span className="required">*</span></span><input name="name" required minLength={2} maxLength={160} defaultValue={initial?.name ?? ""} placeholder="e.g. John Mugisha" /></label>
        </div>
        <label className="field"><span>Company or organisation</span><input name="company" maxLength={160} defaultValue={initial?.company ?? ""} /></label>
        <div className="form-row">
          <label className="field"><span>Email</span><input name="email" type="email" maxLength={254} defaultValue={initial?.email ?? ""} placeholder="name@example.com" /></label>
          <label className="field"><span>Phone</span><input name="phone" type="tel" maxLength={30} defaultValue={initial?.phone ?? ""} placeholder="+256…" /></label>
        </div>
        <div className="form-row">
          <label className="field"><span>Address</span><input name="address" maxLength={500} defaultValue={initial?.address ?? ""} /></label>
          <label className="field"><span>Tax ID (TIN)</span><input name="taxId" maxLength={60} defaultValue={initial?.taxId ?? ""} /></label>
        </div>
        <label className="field"><span>Notes</span><textarea name="notes" rows={3} maxLength={5000} defaultValue={initial?.notes ?? ""} /></label>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Save customer"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function NewCustomerButton({ label = "Add customer", className = "btn btn-primary" }: { label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}><Plus size={15} /> {label}</button>
      <CustomerFormModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function EditCustomerButton({ customer }: { customer: CustomerFormValues }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Edit</button>
      <CustomerFormModal open={open} onClose={() => setOpen(false)} initial={customer} />
    </>
  );
}
