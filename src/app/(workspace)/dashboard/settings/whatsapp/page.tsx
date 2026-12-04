import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { appUrl } from "@/lib/request";
import { WhatsAppForm } from "@/components/settings/support-settings";

export const metadata = { title: "WhatsApp" };

export default async function WhatsAppSettingsPage() {
  const ctx = await requirePageWorkspace("integrations.manage");
  const account = await db.whatsAppAccount.findUnique({ where: { workspaceId: ctx.workspaceId }, select: { phoneNumberId: true, businessAccountId: true, displayPhoneNumber: true, enabled: true, lastError: true } });
  return <WhatsAppForm account={account} webhookUrl={appUrl("/api/webhooks/whatsapp")} configured={{ verifyToken: Boolean(process.env.WHATSAPP_VERIFY_TOKEN), appSecret: Boolean(process.env.WHATSAPP_APP_SECRET) }} />;
}
