import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/services/auth";
import { createInvitation } from "@/lib/services/workspace";
import { assertWithinLimit } from "@/lib/billing/entitlements";

export const GET = workspaceRoute("members.manage", async ({ ctx }) =>
  db.workspaceInvitation.findMany({
    where: { workspaceId: ctx.workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
  }),
);

export const POST = workspaceRoute(
  "members.manage",
  async ({ request, ctx }) => {
    await rateLimit(`invite:${ctx.workspaceId}`, 30, 3600);
    const { email, role } = await parseJson(request, z.object({ email: emailSchema, role: z.enum(["OWNER", "ADMIN", "MANAGER", "STAFF"]) }));
    await assertWithinLimit(ctx.workspaceId, "members");
    const invitation = await createInvitation(ctx, email, role);
    return { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt };
  },
  { status: 201 },
);
