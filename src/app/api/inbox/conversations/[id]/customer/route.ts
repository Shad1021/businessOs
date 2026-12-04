import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { workspaceRoute } from "@/lib/http/api";
import { createCustomer } from "@/lib/services/customers";

/** Creates a customer from the conversation's captured contact details and links it. */
export const POST = workspaceRoute("customers.write", async ({ ctx, params }) => {
  const c = await db.conversation.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!c) throw new ApiError(404, "Conversation not found.");
  if (c.customerId) return { customerId: c.customerId, created: false };
  const name = c.contactName || c.contactEmail || c.contact;
  if (!name || name.length < 2) throw new ApiError(400, "Capture the contact's name, email or phone before creating a customer.");
  const customer = await createCustomer(ctx, { name, email: c.contactEmail, phone: c.contact, company: null, address: null, taxId: null, notes: `Created from ${c.channel === "WHATSAPP" ? "WhatsApp" : "website chat"} conversation.`, ownerId: null });
  await db.conversation.update({ where: { id: c.id }, data: { customerId: customer.id } });
  return { customerId: customer.id, created: true };
});
