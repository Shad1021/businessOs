"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export type ProductValues = { id?: string; type?: string; name?: string; description?: string | null; sku?: string | null; category?: string | null; unit?: string | null; price?: number; costPrice?: number | null; currency?: string; taxRate?: number | null; trackInventory?: boolean; stockQuantity?: number; lowStockThreshold?: number | null; status?: string };

function ProductModal({ open, onClose, initial, currency, categories }: { open: boolean; onClose: () => void; initial?: ProductValues; currency: string; categories: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState(initial?.type ?? "PRODUCT");
  const [track, setTrack] = useState(initial?.trackInventory ?? false);
  const editing = Boolean(initial?.id);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const v = formValues(e.currentTarget);
    const body: Record<string, unknown> = {
      type, name: v.name, description: v.description ?? null, sku: v.sku ?? null, category: v.category ?? null, unit: v.unit ?? null,
      price: Number(v.price ?? 0), costPrice: v.costPrice ? Number(v.costPrice) : null, currency: v.currency ?? currency, taxRate: v.taxRate ? Number(v.taxRate) : null,
      trackInventory: type === "PRODUCT" && track, lowStockThreshold: track && v.lowStockThreshold ? Number(v.lowStockThreshold) : null,
    };
    if (!editing && track) body.stockQuantity = Number(v.stockQuantity ?? 0);
    try {
      await api(editing ? `/api/products/${initial!.id}` : "/api/products", { method: editing ? "PATCH" : "POST", body });
      toast(editing ? "Item updated." : "Item added.");
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} busy={busy} title={editing ? "Edit item" : "Add product or service"}>
      <form className="form" onSubmit={submit}>
        {error && <div className="alert-error" role="alert">{error}</div>}
        <div className="segmented" role="radiogroup" aria-label="Item type" style={{ justifySelf: "start" }}>
          <button type="button" className={type === "PRODUCT" ? "active" : ""} onClick={() => setType("PRODUCT")} aria-pressed={type === "PRODUCT"}>Product</button>
          <button type="button" className={type === "SERVICE" ? "active" : ""} onClick={() => setType("SERVICE")} aria-pressed={type === "SERVICE"}>Service</button>
        </div>
        <div className="form-row">
          <label className="field"><span>Name <span className="required">*</span></span><input name="name" required maxLength={160} defaultValue={initial?.name ?? ""} /></label>
          <label className="field"><span>SKU / code</span><input name="sku" maxLength={60} defaultValue={initial?.sku ?? ""} /></label>
        </div>
        <label className="field"><span>Description</span><textarea name="description" rows={2} maxLength={2000} defaultValue={initial?.description ?? ""} /></label>
        <div className="form-row-3">
          <label className="field"><span>Selling price <span className="required">*</span></span><input name="price" type="number" min={0} step="any" required defaultValue={initial?.price ?? ""} /></label>
          <label className="field"><span>Cost price</span><input name="costPrice" type="number" min={0} step="any" defaultValue={initial?.costPrice ?? ""} /></label>
          <label className="field"><span>Currency</span><input name="currency" maxLength={3} defaultValue={initial?.currency ?? currency} /></label>
        </div>
        <div className="form-row-3">
          <label className="field"><span>Category</span><input name="category" list="product-categories" maxLength={80} defaultValue={initial?.category ?? ""} /><datalist id="product-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className="field"><span>Unit</span><input name="unit" maxLength={30} placeholder={type === "SERVICE" ? "hour, session…" : "piece, kg, box…"} defaultValue={initial?.unit ?? ""} /></label>
          <label className="field"><span>Tax rate (%)</span><input name="taxRate" type="number" min={0} max={100} step="any" defaultValue={initial?.taxRate ?? ""} /></label>
        </div>
        {type === "PRODUCT" && (
          <>
            <label className="checkbox"><input type="checkbox" checked={track} onChange={(e) => setTrack(e.target.checked)} /> Track inventory for this product</label>
            {track && (
              <div className="form-row">
                {!editing ? <label className="field"><span>Opening stock</span><input name="stockQuantity" type="number" step="any" defaultValue={initial?.stockQuantity ?? 0} /></label>
                  : <div className="field"><span>Current stock</span><small>Use “Adjust stock” to change quantities so every change is recorded.</small></div>}
                <label className="field"><span>Low-stock alert at</span><input name="lowStockThreshold" type="number" min={0} step="any" defaultValue={initial?.lowStockThreshold ?? ""} /></label>
              </div>
            )}
          </>
        )}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ProductButton({ initial, currency, categories, label }: { initial?: ProductValues; currency: string; categories: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={initial ? "btn btn-sm btn-ghost" : "btn btn-primary"} onClick={() => setOpen(true)}>{!initial && <Plus size={15} />} {label ?? (initial ? "Edit" : "Add item")}</button>
      {open && <ProductModal open onClose={() => setOpen(false)} initial={initial} currency={currency} categories={categories} />}
    </>
  );
}

export function StockButton({ id, name, unit }: { id: string; name: string; unit?: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(true)}>Adjust stock</button>
      <Modal open={open} onClose={() => setOpen(false)} busy={busy} title={`Adjust stock — ${name}`} description="Use a positive number for stock received and a negative number for stock removed.">
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const v = formValues(e.currentTarget);
          setBusy(true); setError("");
          try {
            await api(`/api/products/${id}/stock`, { body: { delta: Number(v.delta), reason: v.reason } });
            toast("Stock updated."); setOpen(false); router.refresh();
          } catch (err) { setError(err instanceof Error ? err.message : "Could not adjust stock."); } finally { setBusy(false); }
        }}>
          {error && <div className="alert-error">{error}</div>}
          <label className="field"><span>Quantity change{unit ? ` (${unit})` : ""}</span><input name="delta" type="number" step="any" required /></label>
          <label className="field"><span>Reason</span><input name="reason" required minLength={2} maxLength={200} placeholder="e.g. Delivery received, damaged items, stock count" /></label>
          <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Save adjustment</button></div>
        </form>
      </Modal>
    </>
  );
}
