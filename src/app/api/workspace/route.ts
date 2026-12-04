import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { errorResponse, parseJson, workspaceRoute } from "@/lib/http/api";
import { createWorkspace, createWorkspaceSchema, updateWorkspaceSettings, workspaceSettingsSchema } from "@/lib/services/workspace";

/** Current workspace summary (kept for existing clients: `{ ok, workspace: { name, currency } }`). */
export const GET = workspaceRoute(null, async ({ ctx }) => {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
  return NextResponse.json({ ok: true, workspace: { name: workspace.name, currency: workspace.currency }, data: { ...workspace, role: ctx.role } });
});

/**
 * Creates a workspace. During onboarding a user with an existing workspace is sent to the dashboard;
 * pass `additional: true` to create another workspace deliberately.
 */
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ ok: false, error: "Please sign in again." }, { status: 401 });
    const body = await parseJson(request, createWorkspaceSchema.extend({ additional: z.boolean().optional() }));
    if (!body.additional) {
      const existing = await db.workspaceMember.findFirst({ where: { userId: session.userId }, select: { id: true } });
      if (existing) return NextResponse.json({ ok: true, next: "/dashboard" });
    }
    const workspace = await createWorkspace(session.userId, body);
    await db.session.update({ where: { id: session.sessionId }, data: { activeWorkspaceId: workspace.id } });
    return NextResponse.json({ ok: true, workspaceId: workspace.id, next: "/dashboard" }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export const PATCH = workspaceRoute("workspace.manage", async ({ request, ctx }) => {
  const input = await parseJson(request, workspaceSettingsSchema);
  return updateWorkspaceSettings(ctx, input);
});
