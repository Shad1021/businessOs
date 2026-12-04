"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";

type Message = { id: string; sender: "CUSTOMER" | "AI" | "AGENT" | "SYSTEM" | "NOTE"; body: string; status: string; error: string | null; authorId: string | null; createdAt: string };
type Conversation = { id: string; channel: "WEBSITE" | "WHATSAPP"; status: string; contactName: string | null; contact: string | null; contactEmail: string | null; customerId: string | null; assignedToId: string | null; aiEnabled: boolean; escalated: boolean; messages: Message[] };

const SENDER: Record<Message["sender"], string> = { CUSTOMER: "Customer", AI: "AI assistant", AGENT: "", SYSTEM: "System", NOTE: "Internal note" };

export function Thread({ id, members, aiAvailable }: { id: string; members: { id: string; name: string }[]; aiAvailable: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [c, setC] = useState<Conversation | null>(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const names = new Map(members.map((m) => [m.id, m.name]));

  const load = useCallback(async () => {
    try { setC(await api<Conversation>(`/api/inbox/conversations/${id}`)); setError(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the conversation."); }
  }, [id]);
  useEffect(() => { void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [c?.messages.length]);

  async function patch(data: Record<string, unknown>, ok: string) {
    try { await api(`/api/inbox/conversations/${id}`, { method: "PATCH", body: data }); toast(ok); await load(); router.refresh(); }
    catch (err) { toast(err instanceof Error ? err.message : "Update failed.", "error"); }
  }

  if (error) return <div className="card-body"><div className="alert-error">{error}</div></div>;
  if (!c) return <div className="card-body muted">Loading conversation…</div>;
  const name = c.contactName ?? c.contact ?? c.contactEmail ?? "Visitor";
  return (
    <div className="inbox-thread">
      <div className="thread-header">
        <div>
          <strong>{name}</strong> <span className="badge">{c.channel === "WHATSAPP" ? "WhatsApp" : "Website chat"}</span> {c.escalated && <span className="badge badge-danger">Needs a human</span>}
          <div className="small subtle">{[c.contact, c.contactEmail].filter(Boolean).join(" · ")}{c.customerId && <> · <Link href={`/dashboard/customers/${c.customerId}`}>Customer profile</Link></>}</div>
        </div>
        <div className="row">
          {!c.customerId && <button className="btn btn-sm" onClick={async () => { try { const r = await api<{ customerId: string }>(`/api/inbox/conversations/${id}/customer`, { body: {} }); toast("Customer created."); router.push(`/dashboard/customers/${r.customerId}`); } catch (err) { toast(err instanceof Error ? err.message : "Failed.", "error"); } }}>Create customer</button>}
          <button className="btn btn-sm" title="Track this enquiry in your sales pipeline" onClick={async () => {
            const enquiry = c.messages.find((m) => m.sender === "CUSTOMER")?.body ?? "";
            try {
              const lead = await api<{ id: string }>("/api/crm/leads", { body: { name: name.length >= 2 ? name : "WhatsApp enquiry", phone: c.contact, email: c.contactEmail ?? "", source: c.channel === "WHATSAPP" ? "WhatsApp" : "Website", notes: enquiry ? `Enquiry: ${enquiry.slice(0, 2000)}` : null } });
              toast("Saved as a lead."); router.push(`/dashboard/leads/${lead.id}`);
            } catch (err) { toast(err instanceof Error ? err.message : "Could not save the lead.", "error"); }
          }}>Save as lead</button>
          <button className="btn btn-sm btn-primary" title="Quote this customer" onClick={async () => {
            try {
              const customerId = c.customerId ?? (await api<{ customerId: string }>(`/api/inbox/conversations/${id}/customer`, { body: {} })).customerId;
              router.push(`/dashboard/quotations/new?customerId=${customerId}`);
            } catch (err) { toast(err instanceof Error ? err.message : "Could not start a quotation.", "error"); }
          }}>New quotation</button>
          <select className="select" style={{ width: "auto", height: 30 }} value={c.assignedToId ?? ""} onChange={(e) => patch({ assignedToId: e.target.value || null }, "Assignment updated.")} aria-label="Assign to">
            <option value="">Unassigned</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {aiAvailable && (c.aiEnabled
            ? <button className="btn btn-sm" onClick={() => patch({ aiEnabled: false }, "You have taken over from the AI.")}>Take over from AI</button>
            : <button className="btn btn-sm btn-ghost" onClick={() => patch({ aiEnabled: true }, "AI replies re-enabled.")}>Hand back to AI</button>)}
          {c.status === "OPEN" ? <button className="btn btn-sm" onClick={() => patch({ status: "RESOLVED" }, "Conversation closed.")}>Close</button> : <button className="btn btn-sm" onClick={() => patch({ status: "OPEN" }, "Conversation reopened.")}>Reopen</button>}
        </div>
      </div>
      <div className="messages" aria-live="polite">
        {c.messages.map((m) => {
          const cls = m.sender === "CUSTOMER" ? "customer" : m.sender === "AI" ? "ai" : m.sender === "AGENT" ? "agent" : m.sender === "NOTE" ? "note" : "system";
          const label = m.sender === "AGENT" ? (m.authorId ? names.get(m.authorId) ?? "Team" : "Team") : SENDER[m.sender];
          return (
            <div key={m.id} className={`bubble ${cls}`}>
              {m.sender !== "SYSTEM" && <span className="bubble-meta">{label} · {formatDateTime(m.createdAt)}{c.channel === "WHATSAPP" && ["AGENT", "AI"].includes(m.sender) ? ` · ${m.status.toLowerCase()}` : ""}</span>}
              {m.body}
              {m.status === "FAILED" && <span className="bubble-meta" style={{ marginTop: 4 }}>Not delivered: {m.error}</span>}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={async (e) => {
        e.preventDefault();
        if (!body.trim()) return;
        setBusy(true);
        try { await api(`/api/inbox/conversations/${id}/messages`, { body: { body, internal: note } }); setBody(""); await load(); router.refresh(); }
        catch (err) { toast(err instanceof Error ? err.message : "Message not sent.", "error"); } finally { setBusy(false); }
      }}>
        <div style={{ display: "grid", gap: 6, flex: 1 }}>
          <div className="segmented" style={{ justifySelf: "start" }}>
            <button type="button" className={!note ? "active" : ""} onClick={() => setNote(false)}>Reply to customer</button>
            <button type="button" className={note ? "active" : ""} onClick={() => setNote(true)}>Internal note</button>
          </div>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={note ? "Only your team can see this note" : c.aiEnabled ? "Replying will take over from the AI…" : "Type your reply…"} maxLength={4000} aria-label="Message"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit(); }} />
        </div>
        <button className="btn btn-primary" disabled={busy || !body.trim()}>{note ? "Add note" : "Send"}</button>
      </form>
      {c.channel === "WHATSAPP" && <TemplateSender id={id} onSent={load} />}
    </div>
  );
}

function TemplateSender({ id, onSent }: { id: string; onSent: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  if (!open) return <div className="small" style={{ padding: "0 16px 10px" }}><button className="text-link" onClick={() => setOpen(true)}>Send an approved template (outside the 24-hour window)</button></div>;
  return (
    <form className="row" style={{ padding: "0 16px 12px" }} onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      try {
        await api(`/api/inbox/conversations/${id}/template`, { body: { name: f.get("name"), language: f.get("language") || "en", parameters: String(f.get("params") || "").split("|").map((s) => s.trim()).filter(Boolean) } });
        toast("Template submitted to WhatsApp."); setOpen(false); onSent();
      } catch (err) { toast(err instanceof Error ? err.message : "Template not sent.", "error"); }
    }}>
      <input className="input" name="name" placeholder="template_name" required style={{ maxWidth: 200 }} aria-label="Template name" />
      <input className="input" name="language" placeholder="en" style={{ maxWidth: 70 }} aria-label="Language code" />
      <input className="input" name="params" placeholder="Parameters separated by |" style={{ maxWidth: 260 }} aria-label="Parameters" />
      <button className="btn btn-sm">Send template</button>
    </form>
  );
}
