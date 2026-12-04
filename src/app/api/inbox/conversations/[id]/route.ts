import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { audit } from "@/lib/audit";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { notifyUser } from "@/lib/services/notifications";

async function load(workspaceId: string, id: string) {
  const c = await db.conversation.findFirst({ where: { id, workspaceId } });
  if (!c) throw new ApiError(404, "Conversation not found.");
  return c;
}

/** Returns the thread (including internal notes) and marks it read. */
export const GET = workspaceRoute("support.reply", async ({ ctx, params }) => {
  const c = await load(ctx.workspaceId, params.id);
  const messages = await db.message.findMany({ where: { conversationId: c.id }, orderBy: { createdAt: "asc" }, take: 500 });
  if (c.unreadCount) await db.conversation.update({ where: { id: c.id }, data: { unreadCount: 0 } });
  return { ...c, visitorToken: undefined, messages };
});

/** PATCH { status?, assignedToId?, aiEnabled?, customerId? } */
export const PATCH = workspaceRoute("support.reply", async ({ request, ctx, params }) => {
  const c = await load(ctx.workspaceId, params.id);
  const input = await parseJson(request, z.object({
    status: z.enum(["OPEN", "RESOLVED", "ARCHIVED"]).optional(),
    assignedToId: z.string().max(40).nullable().optional(),
    aiEnabled: z.boolean().optional(),
    customerId: z.string().max(40).nullable().optional(),
  }).strict());
  if (input.assignedToId && !(await db.workspaceMember.findFirst({ where: { workspaceId: ctx.workspaceId, userId: input.assignedToId } }))) throw new ApiError(400, "Assignee is not a workspace member.");
  if (input.customerId && !(await db.customer.findFirst({ where: { workspaceId: ctx.workspaceId, id: input.customerId } }))) throw new ApiError(400, "Customer not found.");
  const updated = await db.conversation.update({ where: { id: c.id }, data: { ...input, ...(input.aiEnabled ? { escalated: false } : {}) } });
  if (input.status) {
    await db.message.create({ data: { workspaceId: c.workspaceId, conversationId: c.id, sender: "NOTE", authorId: ctx.userId, body: input.status === "OPEN" ? "Conversation reopened." : `Conversation marked as ${input.status.toLowerCase()}.` } });
  }
  if (input.assignedToId && input.assignedToId !== c.assignedToId && input.assignedToId !== ctx.userId) {
    await notifyUser(ctx.workspaceId, input.assignedToId, { type: "SUPPORT_ASSIGNED", title: `Conversation assigned to you`, body: c.contactName ?? c.contact ?? undefined, link: `/dashboard/inbox?c=${c.id}` });
  }
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "CONVERSATION_UPDATED", type: "Conversation", id: c.id, details: { fields: Object.keys(input) } });
  return { ...updated, visitorToken: undefined };
});
