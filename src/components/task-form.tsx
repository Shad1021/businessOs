"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function TaskButton({ members, defaultAssignee }: { members: { id: string; name: string }[]; defaultAssignee: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}><Plus size={15} /> New task</button>
      <Modal open={open} onClose={() => setOpen(false)} busy={busy} title="New task">
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const v = formValues(e.currentTarget);
          setBusy(true); setError("");
          try {
            await api("/api/tasks", { body: { title: v.title, description: v.description ?? null, dueAt: v.dueAt ? new Date(`${v.dueAt}T09:00:00`).toISOString() : null, assigneeId: v.assigneeId ?? null } });
            toast("Task created."); setOpen(false); router.refresh();
          } catch (err) { setError(err instanceof Error ? err.message : "Could not create the task."); } finally { setBusy(false); }
        }}>
          {error && <div className="alert-error">{error}</div>}
          <label className="field"><span>Title <span className="required">*</span></span><input name="title" required minLength={2} maxLength={200} /></label>
          <label className="field"><span>Details</span><textarea name="description" rows={3} maxLength={4000} /></label>
          <div className="form-row">
            <label className="field"><span>Due date</span><input name="dueAt" type="date" /></label>
            <label className="field"><span>Assign to</span><select name="assigneeId" defaultValue={defaultAssignee}><option value="">Unassigned</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Create task</button></div>
        </form>
      </Modal>
    </>
  );
}
