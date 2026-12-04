"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type Action = Record<string, unknown> & { type: string };
type Condition = { field: string; op: string; value?: string | number };
type Rule = { name: string; trigger: string; conditions: Condition[]; actions: Action[] };

export type BuilderMeta = { triggers: Record<string, string>; actionsFor: Record<string, string[]>; actionLabels: Record<string, string>; fields: Record<string, string[]>; members: { id: string; name: string }[] };

export const RECIPES: { label: string; rule: Rule }[] = [
  { label: "Assign new leads to the team (balanced)", rule: { name: "Assign new leads", trigger: "lead.created", conditions: [], actions: [{ type: "assign_lead", roundRobin: true }] } },
  { label: "Follow-up task when an invoice becomes overdue", rule: { name: "Chase overdue invoices", trigger: "invoice.overdue", conditions: [], actions: [{ type: "create_task", title: "Follow up overdue invoice {{number}}", dueInDays: 0 }, { type: "invoice_reminder" }] } },
  { label: "Welcome email to new customers", rule: { name: "Welcome new customers", trigger: "customer.created", conditions: [{ field: "email", op: "exists" }], actions: [{ type: "email_customer", subject: "Welcome to {{workspace.name}}", body: "Dear {{customer.name}},\n\nThank you for choosing {{workspace.name}}. We look forward to working with you." }] } },
  { label: "Notify the owner when stock is low", rule: { name: "Low stock alert", trigger: "product.low_stock", conditions: [], actions: [{ type: "notify", roles: ["OWNER"], title: "Low stock: {{name}}", body: "Only {{stockQuantity}} left.", email: true }] } },
  { label: "Draft an invoice when a quotation is accepted", rule: { name: "Accepted quote → invoice", trigger: "quotation.accepted", conditions: [], actions: [{ type: "create_invoice_from_quotation" }, { type: "notify", roles: ["OWNER", "MANAGER"], title: "Quotation {{number}} accepted — draft invoice ready" }] } },
  { label: "Alert the team about new customer messages", rule: { name: "New message alert", trigger: "conversation.message_received", conditions: [], actions: [{ type: "notify", roles: ["STAFF", "MANAGER"], title: "New {{channel}} message", body: "{{preview}}" }] } },
];

export function RuleBuilder({ meta, initial, id, label }: { meta: BuilderMeta; initial?: Rule; id?: string; label: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [rule, setRule] = useState<Rule>(initial ?? { name: "", trigger: "lead.created", conditions: [], actions: [] });
  const [busy, setBusy] = useState(false);
  const allowed = meta.actionsFor[rule.trigger] ?? [];
  const setAction = (i: number, patch: Record<string, unknown>) => setRule((r) => ({ ...r, actions: r.actions.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const defaults: Record<string, Action> = {
    create_task: { type: "create_task", title: "Follow up", dueInDays: 1 }, assign_lead: { type: "assign_lead", roundRobin: true },
    notify: { type: "notify", roles: ["OWNER"], title: "" }, email_customer: { type: "email_customer", subject: "", body: "" },
    invoice_reminder: { type: "invoice_reminder" }, create_invoice_from_quotation: { type: "create_invoice_from_quotation" }, add_note: { type: "add_note", body: "" },
  };
  async function save() {
    setBusy(true);
    try {
      await api(id ? `/api/automations/${id}` : "/api/automations", { method: id ? "PATCH" : "POST", body: { ...rule, conditions: rule.conditions.filter((c) => c.field) } });
      toast("Automation saved."); setOpen(false); router.refresh();
    } catch (err) { toast(err instanceof Error ? err.message : "Could not save.", "error"); } finally { setBusy(false); }
  }
  return (
    <>
      <button className={id ? "btn btn-sm btn-ghost" : "btn btn-primary"} onClick={() => setOpen(true)}>{!id && <Plus size={15} />} {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} busy={busy} size="lg" title={id ? "Edit automation" : "New automation"} description="When something happens, Business OS performs the actions you choose.">
        <div className="form">
          {!id && <label className="field"><span>Start from a recipe</span><select defaultValue="" onChange={(e) => { const r = RECIPES[Number(e.target.value)]; if (r) setRule(structuredClone(r.rule)); }}><option value="">Blank automation</option>{RECIPES.map((r, i) => <option key={i} value={i}>{r.label}</option>)}</select></label>}
          <div className="form-row">
            <label className="field"><span>Name</span><input value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} maxLength={120} /></label>
            <label className="field"><span>When</span><select value={rule.trigger} onChange={(e) => setRule({ ...rule, trigger: e.target.value, actions: rule.actions.filter((a) => (meta.actionsFor[e.target.value] ?? []).includes(a.type)) })}>{Object.entries(meta.triggers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div className="field"><span>Only if (optional)</span>
            {rule.conditions.map((c, i) => (
              <div className="row" key={i} style={{ flexWrap: "nowrap" }}>
                <select className="select" value={c.field} onChange={(e) => setRule({ ...rule, conditions: rule.conditions.map((x, n) => (n === i ? { ...x, field: e.target.value } : x)) })}><option value="">Field…</option>{(meta.fields[rule.trigger] ?? []).map((f) => <option key={f}>{f}</option>)}</select>
                <select className="select" value={c.op} onChange={(e) => setRule({ ...rule, conditions: rule.conditions.map((x, n) => (n === i ? { ...x, op: e.target.value } : x)) })}>{[["eq", "is"], ["neq", "is not"], ["contains", "contains"], ["gt", ">"], ["gte", "≥"], ["lt", "<"], ["lte", "≤"], ["exists", "is set"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                {c.op !== "exists" && <input className="input" value={c.value ?? ""} onChange={(e) => setRule({ ...rule, conditions: rule.conditions.map((x, n) => (n === i ? { ...x, value: ["gt", "gte", "lt", "lte"].includes(x.op) ? Number(e.target.value) : e.target.value } : x)) })} />}
                <button type="button" className="icon-button" onClick={() => setRule({ ...rule, conditions: rule.conditions.filter((_, n) => n !== i) })} aria-label="Remove condition"><Trash2 size={13} /></button>
              </div>
            ))}
            {rule.conditions.length < 5 && <button type="button" className="text-link" onClick={() => setRule({ ...rule, conditions: [...rule.conditions, { field: "", op: "eq", value: "" }] })}>+ Add condition</button>}
          </div>
          <div className="field"><span>Then</span>
            {rule.actions.map((a, i) => (
              <div key={i} className="card" style={{ padding: 12 }}>
                <div className="row-between"><strong className="small">{i + 1}. {meta.actionLabels[a.type]}</strong><button type="button" className="icon-button" onClick={() => setRule({ ...rule, actions: rule.actions.filter((_, n) => n !== i) })} aria-label="Remove action"><Trash2 size={13} /></button></div>
                <div className="form" style={{ marginTop: 8 }}>
                  {a.type === "create_task" && <div className="form-row-3">
                    <label className="field" style={{ gridColumn: "span 2" }}><span>Task title</span><input value={String(a.title ?? "")} onChange={(e) => setAction(i, { title: e.target.value })} /></label>
                    <label className="field"><span>Due in days</span><input type="number" min={0} max={365} value={Number(a.dueInDays ?? 1)} onChange={(e) => setAction(i, { dueInDays: Number(e.target.value) })} /></label>
                    <label className="field"><span>Assign to</span><select value={String(a.assignTo ?? "")} onChange={(e) => setAction(i, { assignTo: e.target.value || undefined })}><option value="">Unassigned</option><option value="lead_owner">Lead&apos;s assignee</option>{meta.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
                  </div>}
                  {a.type === "assign_lead" && <label className="field"><span>Assign to</span><select value={a.roundRobin ? "" : String(a.userId ?? "")} onChange={(e) => setAction(i, e.target.value ? { userId: e.target.value, roundRobin: false } : { userId: undefined, roundRobin: true })}><option value="">Team member with fewest open leads</option>{meta.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
                  {a.type === "notify" && <>
                    <div className="row">{["OWNER", "ADMIN", "MANAGER", "STAFF"].map((r) => <label key={r} className="checkbox"><input type="checkbox" checked={(a.roles as string[]).includes(r)} onChange={(e) => setAction(i, { roles: e.target.checked ? [...(a.roles as string[]), r] : (a.roles as string[]).filter((x) => x !== r) })} />{r.toLowerCase()}</label>)}<label className="checkbox"><input type="checkbox" checked={Boolean(a.email)} onChange={(e) => setAction(i, { email: e.target.checked })} />also email</label></div>
                    <label className="field"><span>Title</span><input value={String(a.title ?? "")} onChange={(e) => setAction(i, { title: e.target.value })} /></label>
                    <label className="field"><span>Message</span><input value={String(a.body ?? "")} onChange={(e) => setAction(i, { body: e.target.value })} /></label>
                  </>}
                  {a.type === "email_customer" && <>
                    <label className="field"><span>Subject</span><input value={String(a.subject ?? "")} onChange={(e) => setAction(i, { subject: e.target.value })} /></label>
                    <label className="field"><span>Body</span><textarea rows={4} value={String(a.body ?? "")} onChange={(e) => setAction(i, { body: e.target.value })} /></label>
                  </>}
                  {a.type === "add_note" && <label className="field"><span>Note</span><input value={String(a.body ?? "")} onChange={(e) => setAction(i, { body: e.target.value })} /></label>}
                  {["invoice_reminder", "create_invoice_from_quotation"].includes(a.type) && <span className="small muted">{a.type === "invoice_reminder" ? "Emails the customer a reminder with the invoice link (if they have an email)." : "Creates a draft invoice for review — it is not issued or sent automatically."}</span>}
                </div>
              </div>
            ))}
            {allowed.length > 0 && rule.actions.length < 5 && <select className="select" value="" onChange={(e) => e.target.value && setRule({ ...rule, actions: [...rule.actions, structuredClone(defaults[e.target.value])] })} style={{ maxWidth: 320 }}><option value="">+ Add action…</option>{allowed.map((t) => <option key={t} value={t}>{meta.actionLabels[t]}</option>)}</select>}
          </div>
          <p className="small subtle">Use {"{{field}}"} placeholders such as {(meta.fields[rule.trigger] ?? []).slice(0, 4).map((f) => `{{${f}}}`).join(", ")}.</p>
          <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy || !rule.name || !rule.actions.length} onClick={save}>Save automation</button></div>
        </div>
      </Modal>
    </>
  );
}
