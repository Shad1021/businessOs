import { workspaceRoute } from "@/lib/http/api";
import { fileResponse, getFileOrThrow, readFileBytes } from "@/lib/files/service";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params, request }) => {
  const file = await getFileOrThrow(ctx.workspaceId, params.id);
  const inline = request.nextUrl.searchParams.get("inline") === "1" && (file.mimeType.startsWith("image/") || file.mimeType === "application/pdf");
  return fileResponse(await readFileBytes(file), file, inline);
});
