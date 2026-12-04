"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";

type Settings = { widgetEnabled: boolean; aiEnabled: boolean; greeting: string; allowedOrigins: string[]; widgetKey: string };

export function SupportSettingsForm({ settings, appUrl, aiReady }: { settings: Settings; appUrl: string; aiReady: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (data: Record<string, unknown>, ok = "Settings saved.") => {
    setBusy(true);
    try { await api("/api/support/settings", { method: "PATCH", body: data }); toast(ok); router.refresh(); }
    catch (err) { toast(err instanceof Error ? err.message : "Could not save.", "error"); } finally { setBusy(false); }
  };
  const snippet = `<script src="${appUrl}/widget.js" data-key="${settings.widgetKey}" async></script>`;
  return (
    <div className="stack">
      <section className="card">
        <div className="card-header"><div><h2>Website chat widget</h2><p>Let visitors on your website chat with your team.</p></div>
          <label className="checkbox"><input type="checkbox" checked={settings.widgetEnabled} disabled={busy} onChange={(e) => save({ widgetEnabled: e.target.checked }, e.target.checked ? "Widget enabled." : "Widget disabled.")} /> Enabled</label>
        </div>
        <div className="card-body form">
          <div className="field"><span>Embed code</span><small>Paste this before the closing &lt;/body&gt; tag on every page of your website.</small>
            <div className="row" style={{ flexWrap: "nowrap" }}><input className="input" readOnly value={snippet} onFocus={(e) => e.target.select()} style={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }} aria-label="Embed code" /><button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(snippet); toast("Embed code copied."); }}>Copy</button></div>
          </div>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save({ greeting: f.get("greeting"), allowedOrigins: String(f.get("origins") || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean) });
          }}>
            <label className="field"><span>Greeting</span><input name="greeting" defaultValue={settings.greeting} maxLength={300} /></label>
            <label className="field"><span>Allowed websites</span><textarea name="origins" rows={2} defaultValue={settings.allowedOrigins.join("\n")} placeholder={"https://www.yourbusiness.co.ug"} /><small>One per line. Only these sites can embed your chat. Leave empty to allow any site (not recommended).</small></label>
            <div className="row"><button className="btn btn-primary" disabled={busy}>Save</button><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => window.confirm("Generate a new widget key? The old embed code will stop working.") && save({ regenerateKey: true }, "New widget key generated.")}>Regenerate key</button></div>
          </form>
        </div>
      </section>
      <section className="card">
        <div className="card-header"><div><h2>AI replies</h2><p>The AI answers only from your knowledge base and product catalogue below, labels its messages as AI, and hands the conversation to a human when unsure.</p></div>
          <label className="checkbox"><input type="checkbox" checked={settings.aiEnabled} disabled={busy || !aiReady} onChange={(e) => save({ aiEnabled: e.target.checked })} /> Enabled</label>
        </div>
        {!aiReady && <div className="card-body"><div className="alert alert-warning">No AI provider is configured for this installation, so all conversations go straight to your team.</div></div>}
      </section>
    </div>
  );
}

type Entry = { id: string; kind: string; title: string; content: string };
const KINDS: [string, string][] = [["DESCRIPTION", "About the business"], ["FAQ", "FAQ"], ["POLICY", "Policy"], ["PRODUCT", "Product info"], ["SERVICE", "Service info"], ["HOURS", "Business hours"], ["CONTACT", "Contact info"], ["OTHER", "Other"]];

export function KnowledgeBase({ entries }: { entries: Entry[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<Entry | null | "new">(null);
  const [busy, setBusy] = useState(false);
  const current = editing === "new" ? null : editing;
  return (
    <section className="card">
      <div className="card-header"><div><h2>Knowledge base</h2><p>Facts the AI may use: description, FAQs, policies, hours, delivery areas, contact details.</p></div><button className="btn btn-primary" onClick={() => setEditing("new")}>Add entry</button></div>
      {entries.length === 0 ? <div className="card-body small muted">No entries yet. Start with “About the business”, “Business hours” and your most common questions.</div> : (
        <ul className="list">{entries.map((e) => (
          <li key={e.id} style={{ alignItems: "flex-start" }}>
            <div><span className="badge">{KINDS.find(([k]) => k === e.kind)?.[1]}</span> <strong>{e.title}</strong><div className="small muted" style={{ whiteSpace: "pre-wrap" }}>{e.content.slice(0, 240)}{e.content.length > 240 ? "…" : ""}</div></div>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setEditing(e)}>Edit</button>
              <button className="btn btn-sm btn-ghost" onClick={async () => { if (!window.confirm("Delete this entry?")) return; try { await api(`/api/support/knowledge/${e.id}`, { method: "DELETE" }); toast("Entry deleted."); router.refresh(); } catch (err) { toast(err instanceof Error ? err.message : "Failed.", "error"); } }}>Delete</button>
            </div>
          </li>
        ))}</ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} busy={busy} title={current ? "Edit entry" : "New knowledge entry"} size="lg">
        <form className="form" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const body = { kind: f.get("kind"), title: f.get("title"), content: f.get("content") };
            await api(current ? `/api/support/knowledge/${current.id}` : "/api/support/knowledge", { method: current ? "PATCH" : "POST", body });
            toast("Saved."); setEditing(null); router.refresh();
          } catch (err) { toast(err instanceof Error ? err.message : "Could not save.", "error"); } finally { setBusy(false); }
        }}>
          <div className="form-row">
            <label className="field"><span>Type</span><select name="kind" defaultValue={current?.kind ?? "FAQ"}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="field"><span>Title / question</span><input name="title" required minLength={2} maxLength={200} defaultValue={current?.title ?? ""} /></label>
          </div>
          <label className="field"><span>Content / answer</span><textarea name="content" required rows={8} maxLength={10000} defaultValue={current?.content ?? ""} /></label>
          <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Save</button></div>
        </form>
      </Modal>
    </section>
  );
}

export function WhatsAppForm({ account, webhookUrl, configured }: { account: { phoneNumberId: string; businessAccountId: string | null; displayPhoneNumber: string | null; enabled: boolean; lastError: string | null } | null; webhookUrl: string; configured: { verifyToken: boolean; appSecret: boolean } }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      {(!configured.verifyToken || !configured.appSecret) && <div className="alert alert-warning">The server is missing {[!configured.verifyToken && "WHATSAPP_VERIFY_TOKEN", !configured.appSecret && "WHATSAPP_APP_SECRET"].filter(Boolean).join(" and ")}. Incoming messages cannot be received until an administrator sets them (see docs/WHATSAPP.md).</div>}
      {account && (
        <section className="card"><div className="card-header"><div><h2>Connected number</h2><p>{account.displayPhoneNumber || account.phoneNumberId}</p></div>
          <div className="row">
            <label className="checkbox"><input type="checkbox" checked={account.enabled} onChange={async (e) => { try { await api("/api/whatsapp/account", { method: "PATCH", body: { enabled: e.target.checked } }); router.refresh(); } catch (err) { toast(err instanceof Error ? err.message : "Failed.", "error"); } }} /> Enabled</label>
            <button className="btn btn-danger btn-sm" onClick={async () => { if (!window.confirm("Disconnect WhatsApp? Conversation history is kept.")) return; await api("/api/whatsapp/account", { method: "DELETE" }); toast("Disconnected."); router.refresh(); }}>Disconnect</button>
          </div></div>
          {account.lastError && <div className="card-body"><div className="alert-error">Last error from Meta: {account.lastError}</div></div>}
        </section>
      )}
      <section className="card">
        <div className="card-header"><div><h2>{account ? "Update credentials" : "Connect WhatsApp Business"}</h2><p>Uses the official Meta WhatsApp Business Platform (Cloud API). Credentials are verified with Meta and stored encrypted.</p></div></div>
        <div className="card-body">
          <form className="form" onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            try { await api("/api/whatsapp/account", { method: "PUT", body: { phoneNumberId: f.get("phoneNumberId"), businessAccountId: f.get("businessAccountId") || null, accessToken: f.get("accessToken") } }); toast("WhatsApp connected."); router.refresh(); }
            catch (err) { toast(err instanceof Error ? err.message : "Could not connect.", "error"); } finally { setBusy(false); }
          }}>
            <div className="form-row">
              <label className="field"><span>Phone number ID</span><input name="phoneNumberId" required inputMode="numeric" defaultValue={account?.phoneNumberId ?? ""} /></label>
              <label className="field"><span>WhatsApp Business Account ID</span><input name="businessAccountId" inputMode="numeric" defaultValue={account?.businessAccountId ?? ""} /></label>
            </div>
            <label className="field"><span>Permanent access token (system user)</span><input name="accessToken" type="password" required autoComplete="off" /><small>Never shared with the browser after saving.</small></label>
            <div><button className="btn btn-primary" disabled={busy}>{busy ? "Verifying with Meta…" : "Save and verify"}</button></div>
          </form>
        </div>
      </section>
      <section className="card"><div className="card-header"><h2>Webhook</h2></div><div className="card-body small stack-sm">
        <div>In your Meta app → WhatsApp → Configuration, set the callback URL to:</div>
        <code style={{ padding: 8, background: "var(--surface-2)", borderRadius: 6, overflowWrap: "anywhere" }}>{webhookUrl}</code>
        <div>Use your WHATSAPP_VERIFY_TOKEN as the verify token and subscribe to the <strong>messages</strong> field.</div>
      </div></section>
    </div>
  );
}
