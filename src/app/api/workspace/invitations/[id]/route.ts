import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import { workspaceRoute } from "@/lib/http/api";

export const DELETE = workspaceRoute("members.manage", async ({ ctx, params }) => {
  const result = await db.workspaceInvitation.updateMany({
    where: { id: params.id, workspaceId: ctx.workspaceId, acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (!result.count) throw new ApiError(404, "Invitation not found.");
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "INVITATION_REVOKED", type: "WorkspaceInvitation", id: params.id });
  return { revoked: true };
});
