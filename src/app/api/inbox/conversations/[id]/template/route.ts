import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { sendTemplate } from "@/lib/whatsapp/service";

/** Sends an approved WhatsApp template (required outside the 24-hour customer service window). */
export const POST = workspaceRoute("support.reply", async ({ request, ctx, params }) => {
  const input = await parseJson(request, z.object({ name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, "Use the template's exact name."), language: z.string().trim().min(2).max(10).default("en"), parameters: z.array(z.string().max(1000)).max(10).default([]) }));
  return sendTemplate(ctx, params.id, input);
}, { status: 201 });
