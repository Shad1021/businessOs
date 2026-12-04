import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { aiConfigured } from "@/lib/ai/provider";
import { appUrl } from "@/lib/request";
import { getSupportSettings } from "@/lib/services/support";
import { KnowledgeBase, SupportSettingsForm } from "@/components/settings/support-settings";

export const metadata = { title: "Support settings" };

export default async function SupportSettingsPage() {
  const ctx = await requirePageWorkspace("support.manage");
  const [settings, entries] = await Promise.all([getSupportSettings(ctx.workspaceId), db.knowledgeEntry.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: [{ kind: "asc" }, { title: "asc" }] })]);
  return (
    <div className="stack" style={{ maxWidth: 960 }}>
      <SupportSettingsForm settings={settings} appUrl={appUrl()} aiReady={aiConfigured()} />
      <KnowledgeBase entries={entries} />
    </div>
  );
}
