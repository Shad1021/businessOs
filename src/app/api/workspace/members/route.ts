import { workspaceRoute } from "@/lib/http/api";
import { listMembers } from "@/lib/services/workspace";

export const GET = workspaceRoute("workspace.view", async ({ ctx }) => listMembers(ctx.workspaceId));
