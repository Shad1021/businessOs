import Link from "next/link";
import { Plus } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { aiConfigured } from "@/lib/ai/provider";
import { relativeTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { AssistantChat } from "@/components/assistant/chat";

export const metadata = { title: "AI assistant" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const ctx = await requirePageWorkspace("ai.use");
  const { c } = await searchParams;
  const conversations = await db.aiConversation.findMany({ where: { workspaceId: ctx.workspaceId, userId: ctx.userId }, orderBy: { updatedAt: "desc" }, take: 40, select: { id: true, title: true, updatedAt: true } });
  const selected = c && conversations.some((x) => x.id === c) ? c : null;
  return (
    <>
      <PageHeader title="AI assistant" description="Ask questions about your customers, sales and money. Answers come from your workspace's records." actions={<Link className="btn" href="/dashboard/assistant"><Plus size={15} /> New chat</Link>} />
      <div className="inbox">
        <div className="inbox-list">
          {conversations.length === 0 ? <p className="small muted" style={{ padding: 14 }}>Your conversations appear here.</p> : conversations.map((x) => (
            <Link key={x.id} href={`/dashboard/assistant?c=${x.id}`} className={`inbox-item${x.id === selected ? " active" : ""}`}><strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.title}</strong><span className="small subtle">{relativeTime(x.updatedAt)}</span></Link>
          ))}
        </div>
        <AssistantChat key={selected ?? "new"} conversationId={selected} aiReady={aiConfigured()} />
      </div>
    </>
  );
}
