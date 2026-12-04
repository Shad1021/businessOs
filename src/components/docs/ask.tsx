"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/components/ui/api";

type Source = { n: number; fileId: string; fileName: string; page: number | null; section: string | null; excerpt: string };

export function AskDocuments({ fileIds, aiReady, placeholder }: { fileIds?: string[]; aiReady: boolean; placeholder?: string }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ answer: string; sources: Source[] } | null>(null);
  const [error, setError] = useState("");
  if (!aiReady) return <div className="alert alert-warning">Questions and summaries need an AI provider. An administrator can configure AI_PROVIDER and AI_API_KEY (see docs/DEPLOYMENT.md). Keyword search still works.</div>;
  return (
    <div className="stack-sm">
      <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={async (e) => {
        e.preventDefault();
        if (question.trim().length < 3) return;
        setBusy(true); setError(""); setResult(null);
        try { setResult(await api("/api/documents/ask", { body: { question, fileIds } })); }
        catch (err) { setError(err instanceof Error ? err.message : "Could not answer."); } finally { setBusy(false); }
      }}>
        <input className="input" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={placeholder ?? "Ask a question, e.g. “What is the payment deadline?”"} maxLength={1000} aria-label="Question" />
        <button className="btn btn-primary" disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      {error && <div className="alert-error">{error}</div>}
      {result && (
        <div className="card"><div className="card-body">
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{result.answer}</p>
          {result.sources.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="overline" style={{ color: "var(--text-subtle)" }}>Sources</div>
              <ul className="list" style={{ border: "1px solid var(--border)", borderRadius: 6 }}>
                {result.sources.map((s) => (
                  <li key={s.n} style={{ alignItems: "flex-start", display: "block" }}>
                    <strong>[{s.n}]</strong> <Link href={`/dashboard/documents/${s.fileId}`}>{s.fileName}</Link>{s.page ? `, page ${s.page}` : s.section ? `, ${s.section}` : ""}
                    <div className="small subtle">“{s.excerpt}…”</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div></div>
      )}
    </div>
  );
}
