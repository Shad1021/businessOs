import { db } from "@/lib/db/prisma";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { can } from "@/lib/auth/permissions";
import { ApiError } from "@/lib/http/errors";
import { withAuthors } from "@/lib/services/activity";
import { deleteLead, getLeadOrThrow, leadUpdateSchema, updateLead } from "@/lib/services/leads";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params }) => {
  const lead = await getLeadOrThrow(ctx.workspaceId, params.id);
  const activities = await withAuthors(await db.activity.findMany({ where: { workspaceId: ctx.workspaceId, leadId: lead.id }, orderBy: { createdAt: "desc" }, take: 100 }));
  return { ...lead, activities };
});

export const PATCH = workspaceRoute("leads.write", async ({ request, ctx, params }) => updateLead(ctx, params.id, await parseJson(request, leadUpdateSchema)));

export const DELETE = workspaceRoute("leads.write", async ({ ctx, params }) => {
  if (!can(ctx.role, "pipeline.manage")) throw new ApiError(403, "Only managers can delete leads. Mark it as lost instead.");
  await deleteLead(ctx, params.id);
  return { deleted: true };
});
