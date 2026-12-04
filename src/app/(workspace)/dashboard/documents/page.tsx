import Link from "next/link";
import { Search } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { aiConfigured } from "@/lib/ai/provider";
import { searchChunks } from "@/lib/services/document-intelligence";
import { formatDate } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { DocumentUploader } from "@/components/docs/uploader";
import { AskDocuments } from "@/components/docs/ask";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata = { title: "Documents" };

const size = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const q = sp.q?.trim();
  const [files, hits, classes] = await Promise.all([
    db.storedFile.findMany({ where: { workspaceId: ctx.workspaceId, purpose: "DOCUMENT", ...(sp.type ? { classification: sp.type } : {}) }, orderBy: { createdAt: "desc" }, take: 100 }),
    q && q.length >= 2 ? searchChunks(ctx.workspaceId, q, undefined, 15) : Promise.resolve([]),
    db.storedFile.findMany({ where: { workspaceId: ctx.workspaceId, purpose: "DOCUMENT", classification: { not: null } }, distinct: ["classification"], select: { classification: true } }),
  ]);
  const processing = files.some((f) => f.extractionStatus === "PENDING" || f.extractionStatus === "PROCESSING");
  return (
    <>
      {processing && <AutoRefresh seconds={4} />}
      <PageHeader title="Documents" description="Upload business documents to search them, extract key details and ask questions with cited answers." />
      <div className="stack">
        <DocumentUploader />
        <section className="card"><div className="card-header"><div><h2>Ask your documents</h2><p>Answers cite the document and page they come from.</p></div></div><div className="card-body"><AskDocuments aiReady={aiConfigured()} /></div></section>
        <section className="card">
          <form className="filters" role="search">
            <label className="search-field"><Search size={14} /><input type="search" name="q" defaultValue={q ?? ""} placeholder="Search inside documents" aria-label="Search inside documents" /></label>
            {classes.length > 0 && <select name="type" className="select" defaultValue={sp.type ?? ""} aria-label="Type"><option value="">All types</option>{classes.map((c) => <option key={c.classification} value={c.classification!}>{c.classification}</option>)}</select>}
            <button className="btn btn-sm">Search</button>
            {(q || sp.type) && <Link href="/dashboard/documents" className="text-link">Clear</Link>}
          </form>
          {q ? (
            hits.length ? <ul className="list">{hits.map((h) => <li key={h.id} style={{ display: "block" }}><Link href={`/dashboard/documents/${h.fileId}`}><strong>{h.fileName}</strong></Link> <span className="small subtle">{h.page ? `page ${h.page}` : h.section ?? ""}</span><div className="small muted">{h.content.slice(0, 280)}…</div></li>)}</ul>
              : <EmptyState title="No matches">No document text matches “{q}”.</EmptyState>
          ) : files.length === 0 ? (
            <EmptyState title="No documents yet">Upload contracts, supplier invoices, receipts, statements or spreadsheets to get started.</EmptyState>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Document</th><th>Type</th><th>Status</th><th>Uploaded</th></tr></thead>
              <tbody>{files.map((f) => (
                <tr key={f.id}>
                  <td><Link className="row-link" href={`/dashboard/documents/${f.id}`}><strong>{f.name}</strong></Link><span className="cell-sub">{size(f.size)}{f.pageCount ? ` · ${f.pageCount} pages` : ""}</span></td>
                  <td className="muted">{f.classification ?? "—"}</td>
                  <td><StatusBadge status={f.extractionStatus} label={f.extractionStatus === "UNSUPPORTED" ? "Needs OCR" : undefined} /></td>
                  <td className="muted nowrap">{formatDate(f.createdAt)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </div>
    </>
  );
}
