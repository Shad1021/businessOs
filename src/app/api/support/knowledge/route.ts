import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { knowledgeSchema } from "@/lib/services/knowledge";


export const GET = workspaceRoute("workspace.view", async ({ ctx }) => db.knowledgeEntry.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: [{ kind: "asc" }, { title: "asc" }] }));
export const POST = workspaceRoute("support.manage", async ({ request, ctx }) => {
  const input = await parseJson(request, knowledgeSchema);
  const count = await db.knowledgeEntry.count({ where: { workspaceId: ctx.workspaceId } });
  if (count >= 300) throw new ApiError(400, "The knowledge base can hold up to 300 entries.");
  return db.knowledgeEntry.create({ data: { ...input, workspaceId: ctx.workspaceId } });
}, { status: 201 });
