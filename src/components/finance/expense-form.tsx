"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { toDateInput } from "@/lib/format";
import { METHODS } from "@/components/documents/payment-form";

export type ExpenseValues = { id?: string; categoryId?: string | null; description?: string; vendor?: string | null; amount?: number; currency?: string; spentAt?: string; method?: string; reference?: string | null };

export function ExpenseButton({ categories, currency, initial, needsApproval }: { categories: { id: string; name: string }[]; currency: string; initial?: ExpenseValues; needsApproval: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editing = Boolean(initial?.id);
  return (
    <>
      <button type="button" className={editing ? "btn btn-sm btn-ghost" : "btn btn-primary"} onClick={() => setOpen(true)}>{!editing && <Plus size={15} />} {editing ? "Edit" : "Record expense"}</button>
      <Modal open={open} onClose={() => setOpen(false)} busy={busy} title={editing ? "Edit expense" : "Record an expense"} description={!editing && needsApproval ? "Your expense will be sent to a manager for approval." : undefined}>
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const v = formValues(form);
          setBusy(true); setError("");
          try {
            let receiptFileId: string | undefined;
            const file = (form.elements.namedItem("receipt") as HTMLInputElement | null)?.files?.[0];
            if (file) {
              const fd = new FormData(); fd.set("file", file); fd.set("purpose", "EXPENSE_RECEIPT");
              receiptFileId = (await api<{ id: string }>("/api/files", { form: fd })).id;
            }
            const body = { description: v.description, vendor: v.vendor ?? null, amount: Number(v.amount), currency: v.currency ?? currency, spentAt: new Date(`${v.spentAt}T12:00:00`).toISOString(), method: v.method, reference: v.reference ?? null, categoryId: v.categoryId ?? null, ...(receiptFileId ? { receiptFileId } : {}) };
            await api(editing ? `/api/expenses/${initial!.id}` : "/api/expenses", { method: editing ? "PATCH" : "POST", body });
            toast(editing ? "Expense updated." : "Expense recorded.");
            setOpen(false); router.refresh();
          } catch (err) { setError(err instanceof Error ? err.message : "Could not save the expense."); } finally { setBusy(false); }
        }}>
          {error && <div className="alert-error" role="alert">{error}</div>}
          <label className="field"><span>Description <span className="required">*</span></span><input name="description" required minLength={2} maxLength={500} defaultValue={initial?.description ?? ""} /></label>
          <div className="form-row">
            <label className="field"><span>Amount <span className="required">*</span></span><input name="amount" type="number" min="0.01" step="any" required defaultValue={initial?.amount ?? ""} /></label>
            <label className="field"><span>Currency</span><input name="currency" maxLength={3} defaultValue={initial?.currency ?? currency} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Date</span><input name="spentAt" type="date" required defaultValue={toDateInput(initial?.spentAt ?? new Date())} /></label>
            <label className="field"><span>Category</span><select name="categoryId" defaultValue={initial?.categoryId ?? ""}><option value="">Uncategorised</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Paid to (vendor)</span><input name="vendor" maxLength={160} defaultValue={initial?.vendor ?? ""} /></label>
            <label className="field"><span>Payment method</span><select name="method" defaultValue={initial?.method ?? "CASH"}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Reference</span><input name="reference" maxLength={120} defaultValue={initial?.reference ?? ""} /></label>
            <label className="field"><span>Receipt (PDF or image)</span><input name="receipt" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" /></label>
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save expense"}</button></div>
        </form>
      </Modal>
    </>
  );
}
