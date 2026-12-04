import { z } from "zod";
import { parseQuery, workspaceRoute } from "@/lib/http/api";
import { searchChunks } from "@/lib/services/document-intelligence";

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const { q } = parseQuery(request, z.object({ q: z.string().trim().min(2).max(300) }));
  return (await searchChunks(ctx.workspaceId, q, undefined, 20)).map((h) => ({ ...h, content: h.content.slice(0, 400), rank: Number(h.rank) }));
});
