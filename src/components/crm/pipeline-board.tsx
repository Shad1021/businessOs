"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatMoney } from "@/lib/format";

type Lead = { id: string; name: string; company: string | null; value: number | null; currency: string | null; priority: string; followUpAt: string | null; stageId: string | null };
type Stage = { id: string; name: string; status: string };

/** Kanban board. Drag a card to another column (or use the stage menu on the lead page) to move it. */
export function PipelineBoard({ stages, leads: initial, currency }: { stages: Stage[]; leads: Lead[]; currency: string }) {
  const router = useRouter();
  const toast = useToast();
  const [leads, setLeads] = useState(initial);
  const [over, setOver] = useState<string | null>(null);

  async function move(leadId: string, stageId: string) {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.stageId === stageId) return;
    const previous = leads;
    setLeads((ls) => ls.map((l) => (l.id === leadId ? { ...l, stageId } : l)));
    try {
      await api(`/api/crm/leads/${leadId}`, { method: "PATCH", body: { stageId } });
      router.refresh();
    } catch (err) {
      setLeads(previous);
      toast(err instanceof Error ? err.message : "Could not move the lead.", "error");
    }
  }

  return (
    <div className="board">
      {stages.map((stage) => {
        const items = leads.filter((l) => l.stageId === stage.id);
        const total = items.reduce((a, l) => a + (l.currency === currency || !l.currency ? l.value ?? 0 : 0), 0);
        return (
          <section
            key={stage.id}
            className={`board-column${over === stage.id ? " drop-target" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(stage.id); }}
            onDragLeave={() => setOver((o) => (o === stage.id ? null : o))}
            onDrop={(e) => { e.preventDefault(); setOver(null); void move(e.dataTransfer.getData("text/plain"), stage.id); }}
            aria-label={`${stage.name} stage`}
          >
            <header className="board-column-header">
              <h3>{stage.name} <span className="subtle small">{items.length}</span></h3>
              <span className="small muted">{total ? formatMoney(total, currency) : ""}</span>
            </header>
            <div className="board-column-body">
              {items.map((l) => (
                <Link key={l.id} href={`/dashboard/leads/${l.id}`} className="lead-card" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", l.id)}>
                  <strong>{l.name}</strong>
                  {l.company && <small>{l.company}</small>}
                  <div className="row-between" style={{ marginTop: 6 }}>
                    <span className="small">{l.value ? formatMoney(l.value, l.currency ?? currency) : <span className="subtle">No value</span>}</span>
                    {l.priority === "HIGH" && <span className="badge badge-danger">High</span>}
                  </div>
                  {l.followUpAt && <small style={{ marginTop: 4, color: new Date(l.followUpAt) < new Date() ? "var(--danger)" : undefined }}>Follow up {formatDate(l.followUpAt, { day: "numeric", month: "short" })}</small>}
                </Link>
              ))}
              {!items.length && <p className="subtle small" style={{ margin: 4 }}>No leads</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
