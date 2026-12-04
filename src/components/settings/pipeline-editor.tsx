"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type Stage = { id: string; name: string; status: string; probability: number; leads: number };
const STATUSES = [["NEW", "New"], ["CONTACTED", "Contacted"], ["QUALIFIED", "Qualified"], ["PROPOSAL", "Proposal"], ["WON", "Won (closed)"], ["LOST", "Lost (closed)"]];

export function PipelineEditor({ stages }: { stages: Stage[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); router.refresh(); } catch (err) { toast(err instanceof Error ? err.message : "Failed.", "error"); } finally { setBusy(false); }
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = stages.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => api("/api/crm/stages", { method: "PUT", body: { ids } }), "Order saved.");
  };
  return (
    <div className="stack">
      <section className="card">
        <div className="card-header"><div><h2>Pipeline stages</h2><p>Each stage maps to a reporting status, so “Won” and “Lost” stages close a lead.</p></div></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Order</th><th>Name</th><th>Counts as</th><th className="num">Win probability</th><th className="num">Leads</th><th /></tr></thead>
          <tbody>{stages.map((s, i) => (
            <tr key={s.id}>
              <td><span className="row" style={{ gap: 2 }}>
                <button className="icon-button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={13} /></button>
                <button className="icon-button" disabled={busy || i === stages.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={13} /></button>
              </span></td>
              <td><input className="input" defaultValue={s.name} maxLength={60} aria-label="Stage name" onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && run(() => api(`/api/crm/stages/${s.id}`, { method: "PATCH", body: { name: e.target.value.trim() } }), "Stage renamed.")} /></td>
              <td><select className="select" defaultValue={s.status} aria-label="Reporting status" onChange={(e) => run(() => api(`/api/crm/stages/${s.id}`, { method: "PATCH", body: { status: e.target.value } }), "Stage updated.")}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td className="num"><input className="input" type="number" min={0} max={100} defaultValue={s.probability} style={{ width: 80 }} aria-label="Probability" onBlur={(e) => Number(e.target.value) !== s.probability && run(() => api(`/api/crm/stages/${s.id}`, { method: "PATCH", body: { probability: Number(e.target.value) } }), "Stage updated.")} /></td>
              <td className="num">{s.leads}</td>
              <td className="num">{stages.length > 1 && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => {
                const target = stages.find((x) => x.id !== s.id)!;
                const name = s.leads ? window.prompt(`Move ${s.leads} lead(s) to which stage? Type a stage name.`, target.name) : target.name;
                if (name === null) return;
                const moveTo = stages.find((x) => x.name.toLowerCase() === (name ?? "").toLowerCase() && x.id !== s.id);
                if (!moveTo) return toast("Stage not found.", "error");
                void run(() => api(`/api/crm/stages/${s.id}?moveTo=${moveTo.id}`, { method: "DELETE" }), "Stage removed.");
              }}>Remove</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
      <section className="card"><div className="card-header"><h2>Add a stage</h2></div><div className="card-body">
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          void run(() => api("/api/crm/stages", { body: { name: f.get("name"), status: f.get("status"), probability: Number(f.get("probability") || 0) } }).then(() => form.reset()), "Stage added.");
        }}>
          <input className="input" name="name" required maxLength={60} placeholder="e.g. Negotiation" style={{ maxWidth: 240 }} aria-label="Stage name" />
          <select className="select" name="status" defaultValue="PROPOSAL" style={{ width: "auto" }} aria-label="Counts as">{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <input className="input" name="probability" type="number" min={0} max={100} placeholder="%" style={{ width: 80 }} aria-label="Probability" />
          <button className="btn btn-primary" disabled={busy}>Add stage</button>
        </form>
      </div></section>
    </div>
  );
}
