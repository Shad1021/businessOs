"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Markdown } from "./markdown";

type Item = { id: string; kind: "user" | "assistant" | "tools" | "event"; text: string; createdAt: string };
type Action = { id: string; tool: string; summary: string; status: "PENDING" | "EXECUTED" | "REJECTED" | "FAILED"; result: { link?: string; error?: string } | null };

const SUGGESTIONS = ["Which invoices are overdue?", "Summarise this month's sales", "Show my highest-value open leads", "Which customers have we not contacted in 60 days?", "Summarise our expenses this month", "Draft a friendly payment reminder for my most overdue customer"];

export function AssistantChat({ conversationId, aiReady }: { conversationId: string | null; aiReady: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async (id: string) => {
    const v = await api<{ items: Item[]; actions: Action[] }>(`/api/assistant/conversations/${id}`);
    setItems(v.items); setActions(v.actions);
  }, []);
  useEffect(() => { if (conversationId) load(conversationId).catch((e) => toast(e.message, "error")); else { setItems([]); setActions([]); } }, [conversationId, load, toast]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items.length, busy]);

  async function send(message: string) {
    if (!message.trim() || busy) return;
    setBusy(true); setText("");
    setItems((x) => [...x, { id: `tmp-${Date.now()}`, kind: "user", text: message, createdAt: new Date().toISOString() }]);
    try {
      const r = await api<{ conversationId: string }>("/api/assistant/conversations", { body: { message, conversationId: conversationId ?? undefined } });
      if (r.conversationId !== conversationId) { router.push(`/dashboard/assistant?c=${r.conversationId}`); router.refresh(); }
      await load(r.conversationId);
    } catch (err) {
      toast(err instanceof Error ? err.message : "The assistant could not respond.", "error");
      setText(message);
    } finally { setBusy(false); }
  }

  async function resolve(action: Action, decision: "confirm" | "reject") {
    try {
      await api(`/api/assistant/actions/${action.id}`, { body: { decision } });
      toast(decision === "confirm" ? "Done." : "Cancelled.");
      if (conversationId) await load(conversationId);
    } catch (err) { toast(err instanceof Error ? err.message : "Action failed.", "error"); if (conversationId) await load(conversationId); }
  }

  if (!aiReady) return <div className="card-body"><div className="alert alert-warning">The AI assistant needs an AI provider. An administrator can set AI_PROVIDER, AI_API_KEY and AI_MODEL (see docs/DEPLOYMENT.md).</div></div>;
  return (
    <div className="inbox-thread" style={{ height: "100%" }}>
      <div className="messages">
        {!items.length && !busy && (
          <div style={{ margin: "auto", maxWidth: 560, textAlign: "center" }}>
            <h2 style={{ fontSize: 18, marginBottom: 6 }}>Ask about your business</h2>
            <p className="muted small">The assistant reads your workspace&apos;s real records. It can propose new customers, leads, draft quotations, tasks and notes — you confirm before anything is saved.</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>{SUGGESTIONS.map((s) => <button key={s} className="btn btn-sm" onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {items.map((it) => it.kind === "user" ? <div key={it.id} className="bubble agent"><span className="bubble-meta">You</span>{it.text}</div>
          : it.kind === "assistant" ? <div key={it.id} className="bubble customer" style={{ maxWidth: "min(720px, 92%)", whiteSpace: "normal" }}><span className="bubble-meta">Assistant (AI)</span><Markdown text={it.text} /></div>
          : it.kind === "tools" ? <div key={it.id} className="bubble system">Looked up: {it.text.replace(/_/g, " ")}</div>
          : null)}
        {actions.map((a) => (
          <div key={a.id} className="card" style={{ alignSelf: "flex-start", maxWidth: 560 }}>
            <div className="card-body stack-sm">
              <div className="small subtle">Proposed action · {a.tool.replace(/_/g, " ")}</div>
              <div>{a.summary}</div>
              {a.status === "PENDING" ? (
                <div className="row"><button className="btn btn-primary btn-sm" onClick={() => resolve(a, "confirm")}>Confirm</button><button className="btn btn-sm" onClick={() => resolve(a, "reject")}>Cancel</button></div>
              ) : (
                <div className="row small"><span className={`badge ${a.status === "EXECUTED" ? "badge-success" : a.status === "FAILED" ? "badge-danger" : ""}`}>{a.status === "EXECUTED" ? "Completed" : a.status === "REJECTED" ? "Cancelled" : "Failed"}</span>{a.result?.link && <Link href={a.result.link}>Open</Link>}{a.result?.error && <span className="muted">{a.result.error}</span>}</div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="bubble system">Thinking…</div>}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask a question or describe what you need…" maxLength={4000} aria-label="Message" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
