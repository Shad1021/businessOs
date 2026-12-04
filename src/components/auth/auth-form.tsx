"use client";

import { useState } from "react";

type Field = { name: string; label: string; type?: string; autoComplete?: string; minLength?: number; hint?: string; required?: boolean };

/** Generic auth form: posts JSON to `endpoint`, then follows `next` from the response or shows `successMessage`. */
export function AuthForm({ endpoint, fields, submitLabel, extra, successMessage, redirectTo }: { endpoint: string; fields: Field[]; submitLabel: string; extra?: Record<string, string>; successMessage?: string; redirectTo?: string }) {
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  if (done) return <div className="alert alert-success" role="status">{done}</div>;
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault();
      setError(""); setBusy(true);
      const data = Object.fromEntries(new FormData(e.currentTarget).entries());
      if ("confirm" in data && data.confirm !== data.password) { setBusy(false); return setError("The passwords do not match."); }
      delete data.confirm;
      try {
        const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, ...extra }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.ok === false) {
          const details = body.details ? Object.values(body.details as Record<string, string[]>).flat().join(" ") : "";
          throw new Error(details || body.error || "Something went wrong.");
        }
        const next = redirectTo ?? body.next ?? body.data?.next;
        if (next) { window.location.href = next; return; }
        setDone(body.data?.message ?? successMessage ?? "Done.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setBusy(false);
      }
    }}>
      {fields.map((f) => (
        <label className="field" key={f.name}>
          <span>{f.label}</span>
          <input name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} minLength={f.minLength} required={f.required ?? true} />
          {f.hint && <small>{f.hint}</small>}
        </label>
      ))}
      {error && <div className="alert-error" role="alert">{error}</div>}
      <button className="btn btn-primary" style={{ height: 40 }} disabled={busy}>{busy ? "Please wait…" : submitLabel}</button>
    </form>
  );
}
