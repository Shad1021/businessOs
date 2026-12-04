"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function DocumentUploader() {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  async function upload(files: FileList | File[]) {
    setBusy(true);
    let ok = 0;
    for (const file of Array.from(files).slice(0, 10)) {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("purpose", "DOCUMENT");
      try { await api("/api/files", { form: fd }); ok++; } catch (err) { toast(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`, "error"); }
    }
    setBusy(false);
    if (ok) { toast(`${ok} file${ok === 1 ? "" : "s"} uploaded. Processing has started.`); router.refresh(); }
    if (input.current) input.current.value = "";
  }
  return (
    <div
      className="card"
      style={{ borderStyle: "dashed", background: drag ? "var(--accent-soft)" : undefined }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files); }}
    >
      <div className="card-body row-between">
        <div><strong>Upload documents</strong><div className="small muted">PDF, scanned images (PNG/JPEG/WebP), DOCX, XLSX, CSV or TXT · up to 15 MB each. Macro-enabled files are rejected.</div></div>
        <label className="btn btn-primary">
          <Upload size={15} /> {busy ? "Uploading…" : "Choose files"}
          <input ref={input} type="file" multiple hidden disabled={busy} accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt" onChange={(e) => e.target.files && upload(e.target.files)} />
        </label>
      </div>
    </div>
  );
}
