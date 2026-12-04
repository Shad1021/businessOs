import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { knowledgeSchema } from "@/lib/services/knowledge";

export const PATCH = workspaceRoute("support.manage", async ({ request, ctx, params }) => {
  const input = await parseJson(request, knowledgeSchema.partial());
  const r = await db.knowledgeEntry.updateMany({ where: { id: params.id, workspaceId: ctx.workspaceId }, data: input });
  if (!r.count) throw new ApiError(404, "Entry not found.");
  return db.knowledgeEntry.findUnique({ where: { id: params.id } });
});
export const DELETE = workspaceRoute("support.manage", async ({ ctx, params }) => {
  const r = await db.knowledgeEntry.deleteMany({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!r.count) throw new ApiError(404, "Entry not found.");
  return { deleted: true };
});
