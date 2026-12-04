import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { changeMemberRole, removeMember } from "@/lib/services/workspace";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";

export const PATCH = workspaceRoute("members.manage", async ({ request, ctx, params }) => {
  const { role } = await parseJson(request, z.object({ role: z.enum(["OWNER", "ADMIN", "MANAGER", "STAFF"]) }));
  return changeMemberRole(ctx, params.id, role);
});

/** Members with members.manage can remove others; anyone can remove themselves (leave). */
export const DELETE = workspaceRoute(null, async ({ ctx, params }) => {
  const member = await db.workspaceMember.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId }, select: { userId: true } });
  if (!member) throw new ApiError(404, "Member not found.");
  if (member.userId !== ctx.userId && !can(ctx.role, "members.manage")) throw new ApiError(403, "You do not have permission to do that.");
  await removeMember(ctx, params.id);
  return { removed: true };
});
