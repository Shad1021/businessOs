import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { parseJson, publicRoute } from "@/lib/http/api";
import { switchWorkspace } from "@/lib/services/workspace";

export const POST = publicRoute(async ({ request }) => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  const { workspaceId } = await parseJson(request, z.object({ workspaceId: z.string().min(1).max(40) }));
  await switchWorkspace(session.sessionId, session.userId, workspaceId);
  return { workspaceId };
});
