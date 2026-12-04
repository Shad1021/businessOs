"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type Mode = { value: string; label: string };

/** Adds an internal note or logs an interaction. `url` receives { body, type|channel }. */
export function NoteComposer({ url, modes, field = "type", placeholder = "Add an internal note…" }: { url: string; modes?: Mode[]; field?: "type" | "channel"; placeholder?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [mode, setMode] = useState(modes?.[0]?.value ?? "NOTE");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="stack-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!body.trim()) return;
        setBusy(true);
        try {
          await api(url, { body: { body, ...(modes ? { [field]: mode } : {}) } });
          setBody("");
          toast("Saved to the timeline.");
          router.refresh();
        } catch (err) {
          toast(err instanceof Error ? err.message : "Could not save.", "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      <textarea className="textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} maxLength={5000} aria-label="Note" />
      <div className="row-between">
        {modes ? (
          <select className="select" style={{ width: "auto" }} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Entry type">
            {modes.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        ) : <span />}
        <button className="btn btn-primary btn-sm" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}
