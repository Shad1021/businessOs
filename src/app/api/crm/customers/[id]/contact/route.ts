import { z } from "zod";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { addCustomerNote, logCustomerContact } from "@/lib/services/customers";

/** Logs an interaction (call, meeting, email, WhatsApp…) and updates lastContactedAt. channel NOTE adds an internal note only. */
export const POST = workspaceRoute("customers.write", async ({ request, ctx, params }) => {
  const { channel, body } = await parseJson(request, z.object({ channel: z.enum(["NOTE", "CALL", "MEETING", "EMAIL", "WHATSAPP", "SMS", "OTHER"]), body: z.string().trim().min(1).max(5000) }));
  return channel === "NOTE" ? addCustomerNote(ctx, params.id, body) : logCustomerContact(ctx, params.id, channel, body);
}, { status: 201 });
