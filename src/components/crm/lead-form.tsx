"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { toDateInput } from "@/lib/format";

export type Option = { id: string; name: string };
export type LeadValues = { id?: string; name?: string; email?: string | null; phone?: string | null; company?: string | null; source?: string | null; priority?: string; value?: string | number | null; currency?: string | null; notes?: string | null; followUpAt?: string | Date | null; assignedToId?: string | null; stageId?: string | null };

export const LEAD_SOURCES = ["Referral", "Walk-in", "Website", "WhatsApp", "Facebook", "Instagram", "Phone call", "Event", "Other"];

export function LeadFormModal({ open, onClose, initial, stages, members, currency }: { open: boolean; onClose: () => void; initial?: LeadValues; stages: Option[]; members: Option[]; currency: string }) {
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
    const body = {
      name: v.name, email: v.email ?? "", phone: v.phone ?? null, company: v.company ?? null, source: v.source ?? null,
      priority: v.priority, value: v.value ? Number(v.value) : null, currency: v.currency ?? currency, notes: v.notes ?? null,
      followUpAt: v.followUpAt ? new Date(`${v.followUpAt}T09:00:00`).toISOString() : null, assignedToId: v.assignedToId ?? null, stageId: v.stageId,
    };
    try {
      const saved = await api<{ id: string }>(editing ? `/api/crm/leads/${initial!.id}` : "/api/crm/leads", { method: editing ? "PATCH" : "POST", body });
      toast(editing ? "Lead updated." : "Lead created.");
      onClose();
      if (!editing) router.push(`/dashboard/leads/${saved.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the lead.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} busy={busy} title={editing ? "Edit lead" : "New lead"} description="Track a sales opportunity through your pipeline.">
      <form className="form" onSubmit={submit}>
        {error && <div className="alert-error" role="alert">{error}</div>}
        <div className="form-row">
          <label className="field"><span>Contact name <span className="required">*</span></span><input name="name" required minLength={2} maxLength={160} defaultValue={initial?.name ?? ""} /></label>
          <label className="field"><span>Company</span><input name="company" maxLength={160} defaultValue={initial?.company ?? ""} /></label>
        </div>
        <div className="form-row">
          <label className="field"><span>Email</span><input name="email" type="email" defaultValue={initial?.email ?? ""} /></label>
          <label className="field"><span>Phone</span><input name="phone" type="tel" maxLength={30} defaultValue={initial?.phone ?? ""} /></label>
        </div>
        <div className="form-row-3">
          <label className="field"><span>Stage</span><select name="stageId" defaultValue={initial?.stageId ?? stages[0]?.id}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field"><span>Priority</span><select name="priority" defaultValue={initial?.priority ?? "MEDIUM"}><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>
          <label className="field"><span>Source</span><input name="source" list="lead-sources" maxLength={80} defaultValue={initial?.source ?? ""} /><datalist id="lead-sources">{LEAD_SOURCES.map((s) => <option key={s} value={s} />)}</datalist></label>
        </div>
        <div className="form-row-3">
          <label className="field"><span>Estimated value</span><input name="value" type="number" min={0} step="any" defaultValue={initial?.value ? String(initial.value) : ""} /></label>
          <label className="field"><span>Currency</span><input name="currency" maxLength={3} defaultValue={initial?.currency ?? currency} /></label>
          <label className="field"><span>Follow up on</span><input name="followUpAt" type="date" defaultValue={toDateInput(initial?.followUpAt ?? null)} /></label>
        </div>
        <label className="field"><span>Assigned to</span><select name="assignedToId" defaultValue={initial?.assignedToId ?? ""}><option value="">Unassigned</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="field"><span>Notes</span><textarea name="notes" rows={3} maxLength={5000} defaultValue={initial?.notes ?? ""} /></label>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create lead"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function LeadFormButton(props: { stages: Option[]; members: Option[]; currency: string; initial?: LeadValues; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={props.className ?? "btn btn-primary"} onClick={() => setOpen(true)}>{!props.initial && <Plus size={15} />} {props.label ?? "New lead"}</button>
      <LeadFormModal open={open} onClose={() => setOpen(false)} {...props} />
    </>
  );
}
