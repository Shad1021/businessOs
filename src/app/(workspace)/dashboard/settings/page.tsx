import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { LogoUpload, WorkspaceForm } from "@/components/settings/workspace-form";

export const metadata = { title: "Workspace settings" };

export default async function WorkspaceSettingsPage() {
  const ctx = await requirePageWorkspace();
  const w = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
  const canEdit = can(ctx.role, "workspace.manage");
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <section className="card"><div className="card-header"><h2>Logo</h2></div><div className="card-body">{canEdit ? <LogoUpload hasLogo={Boolean(w.logoFileId)} logoFileId={w.logoFileId} /> : <span className="muted small">Only administrators can change the logo.</span>}</div></section>
      <WorkspaceForm canEdit={canEdit} workspace={{ ...w, defaultTaxRate: Number(w.defaultTaxRate) }} />
    </div>
  );
}
