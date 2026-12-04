import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { parseJson, workspaceRoute } from "@/lib/http/api";

export const GET = workspaceRoute("workspace.view", async ({ ctx }) => db.expenseCategory.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { name: "asc" } }));
export const POST = workspaceRoute("expenses.approve", async ({ request, ctx }) => {
  const { name } = await parseJson(request, z.object({ name: z.string().trim().min(2).max(60) }));
  return db.expenseCategory.create({ data: { workspaceId: ctx.workspaceId, name } });
}, { status: 201 });
