import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { connectAccount } from "@/lib/whatsapp/service";

const safe = (a: { id: string; phoneNumberId: string; businessAccountId: string | null; displayPhoneNumber: string | null; enabled: boolean; lastError: string | null; updatedAt: Date } | null) =>
  a && { id: a.id, phoneNumberId: a.phoneNumberId, businessAccountId: a.businessAccountId, displayPhoneNumber: a.displayPhoneNumber, enabled: a.enabled, lastError: a.lastError, updatedAt: a.updatedAt };

export const GET = workspaceRoute("integrations.manage", async ({ ctx }) => safe(await db.whatsAppAccount.findUnique({ where: { workspaceId: ctx.workspaceId } })));

/** Connect or replace credentials. The access token is verified with Meta and stored encrypted; it is never returned. */
export const PUT = workspaceRoute("integrations.manage", async ({ request, ctx }) => {
  const input = await parseJson(request, z.object({ phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "Enter the numeric Phone number ID from Meta."), businessAccountId: z.string().trim().regex(/^\d{5,30}$/).optional().nullable().or(z.literal("")), accessToken: z.string().trim().min(20).max(1000) }));
  const account = await connectAccount(ctx.workspaceId, { ...input, businessAccountId: input.businessAccountId || null });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "WHATSAPP_CONNECTED", type: "WhatsAppAccount", id: account.id });
  return safe(account);
});

export const PATCH = workspaceRoute("integrations.manage", async ({ request, ctx }) => {
  const { enabled } = await parseJson(request, z.object({ enabled: z.boolean() }));
  return safe(await db.whatsAppAccount.update({ where: { workspaceId: ctx.workspaceId }, data: { enabled } }));
});

export const DELETE = workspaceRoute("integrations.manage", async ({ ctx }) => {
  await db.whatsAppAccount.deleteMany({ where: { workspaceId: ctx.workspaceId } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "WHATSAPP_DISCONNECTED" });
  return { disconnected: true };
});
