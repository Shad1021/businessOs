"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type W = { name: string; industry: string | null; currency: string; timezone: string; email: string | null; phone: string | null; website: string | null; address: string | null; taxId: string | null; defaultTaxRate: number; paymentTerms: string | null; documentFooter: string | null; quotationPrefix: string; invoicePrefix: string; receiptPrefix: string; logoFileId: string | null };

export function WorkspaceForm({ workspace, canEdit }: { workspace: W; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      setBusy(true); setError("");
      try {
        await api("/api/workspace", { method: "PATCH", body: { ...v, email: v.email ?? "", industry: v.industry ?? null, phone: v.phone ?? null, website: v.website ?? null, address: v.address ?? null, taxId: v.taxId ?? null, paymentTerms: v.paymentTerms ?? null, documentFooter: v.documentFooter ?? null, defaultTaxRate: Number(v.defaultTaxRate ?? 0) } });
        toast("Workspace settings saved."); router.refresh();
      } catch (err) { setError(err instanceof Error ? err.message : "Could not save."); } finally { setBusy(false); }
    }}>
      {error && <div className="alert-error">{error}</div>}
      <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
        <section className="card"><div className="card-header"><h2>Business profile</h2></div><div className="card-body form">
          <div className="form-row">
            <label className="field"><span>Business name</span><input name="name" required minLength={2} maxLength={100} defaultValue={workspace.name} /></label>
            <label className="field"><span>Industry</span><input name="industry" maxLength={80} defaultValue={workspace.industry ?? ""} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Email</span><input name="email" type="email" defaultValue={workspace.email ?? ""} /></label>
            <label className="field"><span>Phone</span><input name="phone" maxLength={30} defaultValue={workspace.phone ?? ""} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Website</span><input name="website" maxLength={200} defaultValue={workspace.website ?? ""} /></label>
            <label className="field"><span>Tax ID (TIN)</span><input name="taxId" maxLength={60} defaultValue={workspace.taxId ?? ""} /></label>
          </div>
          <label className="field"><span>Address</span><textarea name="address" rows={2} maxLength={500} defaultValue={workspace.address ?? ""} /></label>
          <div className="form-row">
            <label className="field"><span>Default currency</span><select name="currency" defaultValue={workspace.currency}>{["UGX", "USD", "KES", "TZS", "RWF", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}</select><small>Existing records keep their own currency.</small></label>
            <label className="field"><span>Time zone</span><input name="timezone" maxLength={60} defaultValue={workspace.timezone} /></label>
          </div>
        </div></section>
        <section className="card"><div className="card-header"><h2>Documents</h2></div><div className="card-body form">
          <div className="form-row-3">
            <label className="field"><span>Quotation prefix</span><input name="quotationPrefix" maxLength={10} defaultValue={workspace.quotationPrefix} /></label>
            <label className="field"><span>Invoice prefix</span><input name="invoicePrefix" maxLength={10} defaultValue={workspace.invoicePrefix} /></label>
            <label className="field"><span>Receipt prefix</span><input name="receiptPrefix" maxLength={10} defaultValue={workspace.receiptPrefix} /></label>
          </div>
          <label className="field" style={{ maxWidth: 240 }}><span>Default tax rate (%)</span><input name="defaultTaxRate" type="number" min={0} max={100} step="any" defaultValue={workspace.defaultTaxRate} /><small>Uganda VAT is 18% for registered businesses.</small></label>
          <label className="field"><span>Default payment terms</span><textarea name="paymentTerms" rows={3} maxLength={2000} defaultValue={workspace.paymentTerms ?? ""} placeholder="e.g. Payment due within 14 days. Mobile money: 07XX XXX XXX (Business name)." /></label>
          <label className="field"><span>Document footer</span><input name="documentFooter" maxLength={2000} defaultValue={workspace.documentFooter ?? ""} placeholder="e.g. Thank you for your business." /></label>
        </div></section>
      </fieldset>
      {canEdit ? <div><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button></div> : <p className="small muted">Only owners and administrators can change workspace settings.</p>}
    </form>
  );
}

export function LogoUpload({ hasLogo, logoFileId }: { hasLogo: boolean; logoFileId: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="row">
      {hasLogo && logoFileId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${logoFileId}/download?inline=1`} alt="Workspace logo" style={{ height: 48, maxWidth: 160, objectFit: "contain", border: "1px solid var(--border)", borderRadius: 6, padding: 4, background: "#fff" }} />
      )}
      <label className="btn">
        {busy ? "Uploading…" : hasLogo ? "Replace logo" : "Upload logo"}
        <input type="file" accept="image/png,image/jpeg" hidden disabled={busy} onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          try {
            const fd = new FormData(); fd.set("file", file); fd.set("purpose", "LOGO");
            await api("/api/files", { form: fd });
            toast("Logo updated. It will appear on new PDFs."); router.refresh();
          } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "error"); } finally { setBusy(false); }
        }} />
      </label>
      <span className="small subtle">PNG or JPEG. Shown on quotations, invoices and receipts.</span>
    </div>
  );
}
