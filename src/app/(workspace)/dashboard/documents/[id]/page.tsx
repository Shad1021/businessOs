import { notFound } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { aiConfigured } from "@/lib/ai/provider";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { AskDocuments } from "@/components/docs/ask";
import { AutoRefresh } from "@/components/auto-refresh";

type Extracted = { parties?: string[]; dates?: { label: string; date: string }[]; amounts?: { label: string; amount: string; currency?: string }[]; fields?: Record<string, unknown> };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageWorkspace();
  const { id } = await params;
  const file = await db.storedFile.findFirst({ where: { id, workspaceId: ctx.workspaceId, purpose: "DOCUMENT" } });
  if (!file) notFound();
  const chunks = await db.documentChunk.findMany({ where: { fileId: id }, orderBy: { position: "asc" }, take: 40 });
  const data = (file.extractedData ?? {}) as Extracted;
  const busy = file.extractionStatus === "PENDING" || file.extractionStatus === "PROCESSING";
  return (
    <>
      {busy && <AutoRefresh seconds={3} />}
      <PageHeader crumbs={[{ label: "Documents", href: "/dashboard/documents" }, { label: file.name }]} title={file.name}
        description={<><StatusBadge status={file.extractionStatus} label={file.extractionStatus === "UNSUPPORTED" ? "Needs OCR" : undefined} /> {file.classification && <span className="badge">{file.classification}</span>} · Uploaded {formatDateTime(file.createdAt)}</>}
        actions={<>
          <a className="btn" href={`/api/files/${file.id}/download`}>Download</a>
          {!busy && <ActionButton url={`/api/files/${file.id}`} success="Reprocessing started.">Reprocess</ActionButton>}
          {can(ctx.role, "files.delete") && <ActionButton url={`/api/files/${file.id}`} method="DELETE" className="btn btn-danger" confirm="Delete this document and its extracted text?" redirectTo="/dashboard/documents" success="Document deleted.">Delete</ActionButton>}
        </>} />
      {file.extractionError && <div className={`alert ${file.extractionStatus === "FAILED" ? "alert-error" : "alert-warning"}`} style={{ marginBottom: 16 }}>{file.extractionError}</div>}
      <div className="layout-main-aside">
        <div className="stack">
          <section className="card"><div className="card-header"><h2>Ask about this document</h2></div><div className="card-body"><AskDocuments fileIds={[file.id]} aiReady={aiConfigured()} placeholder="e.g. Summarise this document · What is the total amount? · Find the deadline" /></div></section>
          {file.summary && <section className="card"><div className="card-header"><h2>AI summary</h2><span className="small subtle">Generated from the document text — verify important details.</span></div><div className="card-body"><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{file.summary}</p></div></section>}
          <section className="card">
            <div className="card-header"><h2>Extracted text</h2><span className="small subtle">{chunks.length ? `First ${chunks.length} sections` : ""}</span></div>
            {chunks.length ? <div className="card-body stack-sm" style={{ maxHeight: 600, overflowY: "auto" }}>{chunks.map((c) => <div key={c.id}><div className="small subtle">{c.page ? `Page ${c.page}` : c.section ?? ""}</div><p className="small" style={{ whiteSpace: "pre-wrap", margin: "2px 0 0" }}>{c.content}</p></div>)}</div>
              : <div className="card-body small muted">{busy ? "Processing…" : "No text was extracted."}</div>}
          </section>
        </div>
        <aside className="card">
          <div className="card-header"><h3>Key details</h3></div>
          <div className="card-body stack-sm small">
            {!data.parties?.length && !data.dates?.length && !data.amounts?.length && <span className="muted">{aiConfigured() ? "No key details extracted yet." : "Key details are extracted when an AI provider is configured."}</span>}
            {!!data.parties?.length && <div><div className="overline" style={{ color: "var(--text-subtle)" }}>Parties</div>{data.parties.join(", ")}</div>}
            {!!data.dates?.length && <div><div className="overline" style={{ color: "var(--text-subtle)" }}>Dates</div><dl className="dl">{data.dates.map((d, i) => <div key={i}><dt>{d.label}</dt><dd>{d.date}</dd></div>)}</dl></div>}
            {!!data.amounts?.length && <div><div className="overline" style={{ color: "var(--text-subtle)" }}>Amounts</div><dl className="dl">{data.amounts.map((a, i) => <div key={i}><dt>{a.label}</dt><dd>{a.currency ? `${a.currency} ` : ""}{a.amount}</dd></div>)}</dl></div>}
            {data.fields && Object.keys(data.fields).length > 0 && <div><div className="overline" style={{ color: "var(--text-subtle)" }}>Other</div><dl className="dl">{Object.entries(data.fields).slice(0, 12).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>)}</dl></div>}
          </div>
        </aside>
      </div>
    </>
  );
}
