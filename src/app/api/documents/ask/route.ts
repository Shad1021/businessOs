import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { assertFeature } from "@/lib/billing/entitlements";
import { askDocuments } from "@/lib/services/document-intelligence";

export const POST = workspaceRoute("ai.use", async ({ request, ctx }) => {
  await rateLimit(`doc-ask:${ctx.userId}`, 30, 600);
  await assertFeature(ctx.workspaceId, "documentIntelligence");
  const { question, fileIds } = await parseJson(request, z.object({ question: z.string().trim().min(3).max(1000), fileIds: z.array(z.string().max(40)).max(10).optional() }));
  return askDocuments(ctx, question, fileIds);
});
