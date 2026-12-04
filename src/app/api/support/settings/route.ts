import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { generateToken } from "@/lib/auth/tokens";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { getSupportSettings } from "@/lib/services/support";

export const GET = workspaceRoute("support.manage", async ({ ctx }) => getSupportSettings(ctx.workspaceId));

const origin = z.string().trim().url().transform((u) => new URL(u).origin).refine((o) => /^https?:\/\//.test(o), "Use an http(s) origin.");

export const PATCH = workspaceRoute("support.manage", async ({ request, ctx }) => {
  const input = await parseJson(request, z.object({
    widgetEnabled: z.boolean().optional(),
    aiEnabled: z.boolean().optional(),
    greeting: z.string().trim().min(2).max(300).optional(),
    allowedOrigins: z.array(origin).max(20).optional(),
    regenerateKey: z.boolean().optional(),
  }).strict());
  const { regenerateKey, ...data } = input;
  await getSupportSettings(ctx.workspaceId);
  const updated = await db.supportSettings.update({ where: { workspaceId: ctx.workspaceId }, data: { ...data, ...(regenerateKey ? { widgetKey: generateToken(18) } : {}) } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "SUPPORT_SETTINGS_UPDATED", type: "SupportSettings", id: updated.id, details: { fields: Object.keys(input) } });
  return updated;
});
