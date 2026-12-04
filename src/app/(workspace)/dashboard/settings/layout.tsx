import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { SettingsTabs } from "@/components/settings/settings-tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageWorkspace();
  const admin = can(ctx.role, "workspace.manage");
  const tabs = [
    { href: "/dashboard/settings", label: "Workspace" },
    { href: "/dashboard/settings/members", label: "Team" },
    ...(can(ctx.role, "pipeline.manage") ? [{ href: "/dashboard/settings/pipeline", label: "Pipeline" }] : []),
    ...(can(ctx.role, "support.manage") ? [{ href: "/dashboard/settings/support", label: "Support & AI" }] : []),
    ...(can(ctx.role, "integrations.manage") ? [{ href: "/dashboard/settings/whatsapp", label: "WhatsApp" }] : []),
    { href: "/dashboard/settings/billing", label: "Plan & billing" },
    { href: "/dashboard/settings/account", label: "My account" },
    ...(admin ? [{ href: "/dashboard/settings/emails", label: "Email log" }, { href: "/dashboard/settings/audit", label: "Audit log" }] : []),
  ];
  return (
    <>
      <PageHeader title="Settings" description={`Manage ${ctx.workspace.name} and your account.`} />
      <SettingsTabs tabs={tabs} />
      {children}
    </>
  );
}
