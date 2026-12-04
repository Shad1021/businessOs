import { resolveWorkspace } from "./context";

/**
 * API-safe authentication and workspace resolver. Unlike requireWorkspace(), it never redirects;
 * it returns a result that API routes convert into JSON responses.
 */
export async function getApiWorkspace() {
  const result = await resolveWorkspace();
  if (!result.ok) return { ok: false as const, status: result.status, error: result.error };
  return { ok: true as const, workspaceId: result.ctx.workspaceId, userId: result.ctx.userId, role: result.ctx.role };
}
