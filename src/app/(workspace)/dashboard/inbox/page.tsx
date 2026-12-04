import Link from "next/link";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { aiConfigured } from "@/lib/ai/provider";
import { db } from "@/lib/db/prisma";
import { inboxList } from "@/lib/services/support";
import { memberOptions } from "@/lib/services/members";
import { relativeTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { Thread } from "@/components/inbox/thread";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata = { title: "Inbox" };

export default async function InboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace("support.reply");
  const sp = await searchParams;
  const [conversations, members, settings, whatsapp] = await Promise.all([
    inboxList(ctx.workspaceId, { status: sp.status, channel: sp.channel, assignedToId: sp.mine === "1" ? ctx.userId : undefined, escalated: sp.escalated === "1" }),
    memberOptions(ctx.workspaceId),
    db.supportSettings.findUnique({ where: { workspaceId: ctx.workspaceId } }),
    db.whatsAppAccount.findUnique({ where: { workspaceId: ctx.workspaceId }, select: { enabled: true } }),
  ]);
  const selected = sp.c && (conversations.some((c) => c.id === sp.c) || (await db.conversation.findFirst({ where: { id: sp.c, workspaceId: ctx.workspaceId }, select: { id: true } }))) ? sp.c : conversations[0]?.id;
  const qs = (p: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries({ ...sp, ...p }).filter(([, v]) => v) as [string, string][]); return `/dashboard/inbox?${s}`; };
  const noChannels = !settings?.widgetEnabled && !whatsapp?.enabled;
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader title="Inbox" description="Website chat and WhatsApp conversations, with AI replies clearly marked." actions={can(ctx.role, "support.manage") ? <Link className="btn" href="/dashboard/settings/support">Support settings</Link> : undefined} />
      {noChannels && <div className="alert alert-info" style={{ marginBottom: 14 }}>No channels are switched on yet. {can(ctx.role, "support.manage") ? <>Enable the website chat widget in <Link href="/dashboard/settings/support">Support settings</Link> or connect <Link href="/dashboard/settings/whatsapp">WhatsApp</Link>.</> : "Ask an administrator to enable the website chat or WhatsApp."}</div>}
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="segmented">
          {[["OPEN", "Open"], ["RESOLVED", "Closed"], ["ARCHIVED", "Archived"]].map(([v, l]) => <Link key={v} href={qs({ status: v, c: undefined })} className={(sp.status ?? "OPEN") === v ? "active" : ""}>{l}</Link>)}
        </div>
        <div className="segmented">
          <Link href={qs({ channel: undefined, c: undefined })} className={!sp.channel ? "active" : ""}>All channels</Link>
          <Link href={qs({ channel: "WEBSITE", c: undefined })} className={sp.channel === "WEBSITE" ? "active" : ""}>Website</Link>
          <Link href={qs({ channel: "WHATSAPP", c: undefined })} className={sp.channel === "WHATSAPP" ? "active" : ""}>WhatsApp</Link>
        </div>
        <div className="segmented">
          <Link href={qs({ mine: undefined, escalated: undefined, c: undefined })} className={!sp.mine && !sp.escalated ? "active" : ""}>Everyone</Link>
          <Link href={qs({ mine: "1", c: undefined })} className={sp.mine === "1" ? "active" : ""}>Assigned to me</Link>
          <Link href={qs({ escalated: "1", c: undefined })} className={sp.escalated === "1" ? "active" : ""}>Needs a human</Link>
        </div>
      </div>
      <div className="inbox">
        <div className="inbox-list">
          {conversations.length === 0 ? <EmptyState title="No conversations">New chats from your website or WhatsApp will appear here.</EmptyState> : conversations.map((c) => (
            <Link key={c.id} href={qs({ c: c.id })} className={`inbox-item${c.id === selected ? " active" : ""}`}>
              <div className="row-between"><strong>{c.contactName ?? c.contact ?? c.contactEmail ?? "Visitor"}</strong><span className="small subtle">{c.lastMessageAt ? relativeTime(c.lastMessageAt) : ""}</span></div>
              <div className="small muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.messages[0] ? `${c.messages[0].sender === "AI" ? "AI: " : c.messages[0].sender === "AGENT" ? "You: " : ""}${c.messages[0].body}` : c.subject}</div>
              <div className="row" style={{ gap: 4, marginTop: 4 }}>
                <span className="badge">{c.channel === "WHATSAPP" ? "WhatsApp" : "Website"}</span>
                {c.unreadCount > 0 && <span className="badge badge-accent">{c.unreadCount} new</span>}
                {c.escalated && <span className="badge badge-danger">Needs human</span>}
                {c.aiEnabled && !c.escalated && <span className="badge">AI on</span>}
              </div>
            </Link>
          ))}
        </div>
        {selected ? <Thread key={selected} id={selected} members={members} aiAvailable={aiConfigured() && Boolean(settings?.aiEnabled)} /> : <div className="inbox-thread"><EmptyState title="Select a conversation" /></div>}
      </div>
    </>
  );
}
