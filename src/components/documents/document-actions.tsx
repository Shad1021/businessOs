"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Link2, Mail } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";

type Props = {
  kind: "QUOTATION" | "INVOICE";
  id: string;
  status: string;
  shareUrl: string | null;
  hasEmail: boolean;
  canCancel: boolean;
  convertedInvoiceId?: string | null;
};

export function DocumentActions({ kind, id, status, shareUrl, hasEmail, canCancel, convertedInvoiceId }: Props) {
  const router = useRouter();
  const toast = useToast();
  const base = kind === "QUOTATION" ? "quotations" : "invoices";
  const [busy, setBusy] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [message, setMessage] = useState("");

  async function act(action: string, extra: Record<string, unknown> = {}, ok?: string) {
    setBusy(action);
    try {
      const data = await api<{ id?: string; to?: string }>(`/api/${base}/${id}/actions`, { body: { action, ...extra } });
      if (action === "convert" && data?.id) {
        toast("Draft invoice created from this quotation.");
        router.push(`/dashboard/invoices/${data.id}`);
      } else if (action === "email") {
        toast(`Email queued to ${data?.to}. Check Settings → Email log for delivery status.`);
        setEmailOpen(false);
      } else if (ok) toast(ok);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong.", "error");
    } finally {
      setBusy(null);
    }
  }

  const closed = ["CANCELLED", "VOID"].includes(status);
  return (
    <>
      {status === "DRAFT" && <Link className="btn" href={`/dashboard/${base}/${id}/edit`}>Edit</Link>}
      {status === "DRAFT" && (
        <button className="btn btn-danger" disabled={!!busy} onClick={async () => {
          if (!window.confirm("Delete this draft?")) return;
          setBusy("delete");
          try { await api(`/api/${base}/${id}`, { method: "DELETE" }); toast("Draft deleted."); router.push(`/dashboard/${base}`); router.refresh(); }
          catch (err) { toast(err instanceof Error ? err.message : "Could not delete.", "error"); setBusy(null); }
        }}>Delete</button>
      )}
      <a className="btn" href={`/api/${base}/${id}/pdf`}><Download size={14} /> PDF</a>
      {shareUrl && !closed && (
        <button className="btn" onClick={async () => { await navigator.clipboard.writeText(shareUrl); toast("Share link copied."); }}><Link2 size={14} /> Copy link</button>
      )}
      {!closed && (
        <button className="btn" disabled={!!busy || !hasEmail} title={hasEmail ? "" : "The customer has no email address"} onClick={() => setEmailOpen(true)}><Mail size={14} /> Email</button>
      )}
      {status === "DRAFT" && <button className="btn btn-primary" disabled={!!busy} onClick={() => act("finalize", {}, kind === "INVOICE" ? "Invoice issued." : "Quotation marked as sent.")}>{kind === "INVOICE" ? "Issue invoice" : "Mark as sent"}</button>}
      {kind === "QUOTATION" && status === "SENT" && (
        <>
          <button className="btn" disabled={!!busy} onClick={() => act("reject", {}, "Quotation marked as rejected.")}>Rejected</button>
          <button className="btn" disabled={!!busy} onClick={() => act("accept", {}, "Quotation marked as accepted.")}>Accepted</button>
        </>
      )}
      {kind === "QUOTATION" && ["SENT", "ACCEPTED"].includes(status) && (
        convertedInvoiceId ? <Link className="btn btn-primary" href={`/dashboard/invoices/${convertedInvoiceId}`}>View invoice</Link>
          : <button className="btn btn-primary" disabled={!!busy} onClick={() => act("convert")}>Convert to invoice</button>
      )}
      {canCancel && !closed && status !== "DRAFT" && status !== "PAID" && (
        <button className="btn btn-danger" disabled={!!busy} onClick={() => {
          const reason = window.prompt(`Why are you cancelling this ${kind.toLowerCase()}? The record is kept.`);
          if (reason !== null) void act("cancel", { reason }, "Cancelled.");
        }}>Cancel</button>
      )}
      <Modal open={emailOpen} onClose={() => setEmailOpen(false)} busy={busy === "email"} title={`Email ${kind.toLowerCase()}`} description={status === "DRAFT" ? "Sending will finalise this document and assign its number." : "The customer receives a secure link to view and download the PDF."}>
        <div className="form">
          <label className="field"><span>Message (optional)</span><textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} /></label>
          <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={() => setEmailOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy === "email"} onClick={() => act("email", { message: message || undefined })}>{busy === "email" ? "Sending…" : "Send email"}</button></div>
        </div>
      </Modal>
    </>
  );
}
