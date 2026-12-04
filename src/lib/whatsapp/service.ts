import { createHmac } from "node:crypto";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { safeEqual } from "@/lib/auth/tokens";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { assertFeature, assertWithinLimit } from "@/lib/billing/entitlements";
import { receiveCustomerMessage } from "@/lib/services/support";

const GRAPH = () => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v21.0"}`;
const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Verifies Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret). */
export function verifySignature(rawBody: string, header: string | null, appSecret = process.env.WHATSAPP_APP_SECRET): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  return safeEqual(expected, header);
}

async function graph(path: string, token: string, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${GRAPH()}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: number } };
  if (!res.ok) throw new Error(json.error?.message ? `WhatsApp API: ${json.error.message}` : `WhatsApp API error ${res.status}`);
  return json;
}

/** Saves a workspace's WhatsApp number after verifying the credentials with Meta. */
export async function connectAccount(workspaceId: string, input: { phoneNumberId: string; businessAccountId?: string | null; accessToken: string }) {
  await assertFeature(workspaceId, "whatsapp");
  let info: Record<string, unknown>;
  try {
    info = await graph(`/${encodeURIComponent(input.phoneNumberId)}?fields=display_phone_number,verified_name`, input.accessToken);
  } catch (error) {
    throw new ApiError(400, `Meta rejected these credentials: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  const taken = await db.whatsAppAccount.findUnique({ where: { phoneNumberId: input.phoneNumberId } });
  if (taken && taken.workspaceId !== workspaceId) throw new ApiError(409, "This WhatsApp number is connected to another workspace.");
  return db.whatsAppAccount.upsert({
    where: { workspaceId },
    create: { workspaceId, phoneNumberId: input.phoneNumberId, businessAccountId: input.businessAccountId || null, displayPhoneNumber: String(info.display_phone_number ?? ""), accessTokenEncrypted: encryptSecret(input.accessToken) },
    update: { phoneNumberId: input.phoneNumberId, businessAccountId: input.businessAccountId || null, displayPhoneNumber: String(info.display_phone_number ?? ""), accessTokenEncrypted: encryptSecret(input.accessToken), enabled: true, lastError: null },
  });
}

/** Sends a stored outbound message (AGENT/AI/SYSTEM) to WhatsApp and records the provider result honestly. */
export async function deliverWhatsAppMessage(messageId: string) {
  const message = await db.message.findUniqueOrThrow({ where: { id: messageId }, include: { conversation: true } });
  const conversation = message.conversation;
  const account = await db.whatsAppAccount.findUnique({ where: { workspaceId: conversation.workspaceId } });
  const fail = (error: string) => db.message.update({ where: { id: messageId }, data: { status: "FAILED", error } });
  if (!account?.enabled) return fail("WhatsApp is not connected for this workspace.");
  if (!conversation.externalId) return fail("This conversation has no WhatsApp contact.");
  const lastInbound = await db.message.findFirst({ where: { conversationId: conversation.id, sender: "CUSTOMER" }, orderBy: { createdAt: "desc" } });
  if (!lastInbound || Date.now() - lastInbound.createdAt.getTime() > WINDOW_MS) {
    return fail("Outside WhatsApp's 24-hour customer service window. Send an approved template message instead.");
  }
  try {
    const res = (await graph(`/${account.phoneNumberId}/messages`, decryptSecret(account.accessTokenEncrypted), {
      method: "POST",
      body: { messaging_product: "whatsapp", recipient_type: "individual", to: conversation.externalId, type: "text", text: { preview_url: false, body: message.body.slice(0, 4096) } },
    })) as { messages?: { id: string }[] };
    // "SENT" means Meta accepted the message; delivery/read are confirmed later by status webhooks.
    return db.message.update({ where: { id: messageId }, data: { status: "SENT", externalId: res.messages?.[0]?.id ?? null, error: null } });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Send failed.";
    await db.whatsAppAccount.update({ where: { id: account.id }, data: { lastError: msg.slice(0, 500) } });
    return fail(msg.slice(0, 500));
  }
}

export async function sendTemplate(ctx: { workspaceId: string; userId: string }, conversationId: string, template: { name: string; language: string; parameters: string[] }) {
  const conversation = await db.conversation.findFirst({ where: { id: conversationId, workspaceId: ctx.workspaceId, channel: "WHATSAPP" } });
  if (!conversation?.externalId) throw new ApiError(404, "WhatsApp conversation not found.");
  const account = await db.whatsAppAccount.findUnique({ where: { workspaceId: ctx.workspaceId } });
  if (!account?.enabled) throw new ApiError(400, "WhatsApp is not connected.");
  const message = await db.message.create({ data: { workspaceId: ctx.workspaceId, conversationId, sender: "AGENT", authorId: ctx.userId, status: "PENDING", body: `[Template: ${template.name}] ${template.parameters.join(" · ")}`.trim() } });
  try {
    const res = (await graph(`/${account.phoneNumberId}/messages`, decryptSecret(account.accessTokenEncrypted), {
      method: "POST",
      body: {
        messaging_product: "whatsapp", to: conversation.externalId, type: "template",
        template: { name: template.name, language: { code: template.language }, ...(template.parameters.length ? { components: [{ type: "body", parameters: template.parameters.map((text) => ({ type: "text", text })) }] } : {}) },
      },
    })) as { messages?: { id: string }[] };
    return db.message.update({ where: { id: message.id }, data: { status: "SENT", externalId: res.messages?.[0]?.id ?? null } });
  } catch (error) {
    return db.message.update({ where: { id: message.id }, data: { status: "FAILED", error: (error instanceof Error ? error.message : "Send failed.").slice(0, 500) } });
  }
}

type WaMessage = { from: string; id: string; timestamp?: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } }; image?: { caption?: string }; document?: { filename?: string; caption?: string }; location?: { latitude: number; longitude: number; name?: string } };
type WaStatus = { id: string; status: "sent" | "delivered" | "read" | "failed"; errors?: { title?: string; message?: string }[] };
type WaValue = { metadata?: { phone_number_id?: string }; contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: WaMessage[]; statuses?: WaStatus[] };

function messageText(m: WaMessage) {
  switch (m.type) {
    case "text": return m.text?.body ?? "";
    case "button": return m.button?.text ?? "[Button]";
    case "interactive": return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "[Interactive reply]";
    case "image": return `[Image]${m.image?.caption ? ` ${m.image.caption}` : ""}`;
    case "document": return `[Document: ${m.document?.filename ?? "file"}]${m.document?.caption ? ` ${m.document.caption}` : ""}`;
    case "location": return `[Location] ${m.location?.name ?? ""} (${m.location?.latitude}, ${m.location?.longitude})`;
    default: return `[${m.type} message — open WhatsApp to view]`;
  }
}

/** Processes a verified webhook payload. Idempotent on Meta message IDs (Meta retries deliveries). */
export async function handleWebhook(payload: { entry?: { changes?: { value?: WaValue }[] }[] }) {
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value || !phoneNumberId) continue;
      const account = await db.whatsAppAccount.findUnique({ where: { phoneNumberId } });
      if (!account?.enabled) continue;

      for (const status of value.statuses ?? []) {
        const map = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" } as const;
        await db.message.updateMany({
          where: { workspaceId: account.workspaceId, externalId: status.id },
          data: { status: map[status.status] ?? "SENT", ...(status.status === "failed" ? { error: status.errors?.map((e) => e.message ?? e.title).join("; ").slice(0, 500) || "Delivery failed" } : {}) },
        });
      }

      for (const m of value.messages ?? []) {
        if (await db.message.findFirst({ where: { workspaceId: account.workspaceId, externalId: m.id }, select: { id: true } })) continue;
        const name = value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
        let conversation = await db.conversation.findFirst({ where: { workspaceId: account.workspaceId, channel: "WHATSAPP", externalId: m.from }, orderBy: { createdAt: "desc" } });
        if (!conversation || conversation.status === "ARCHIVED") {
          try { await assertWithinLimit(account.workspaceId, "conversations"); } catch { continue; }
          const digits = m.from.slice(-9);
          const customer = await db.customer.findFirst({ where: { workspaceId: account.workspaceId, archivedAt: null, phone: { contains: digits } }, select: { id: true } });
          const settings = await db.supportSettings.findUnique({ where: { workspaceId: account.workspaceId } });
          conversation = await db.conversation.create({ data: { workspaceId: account.workspaceId, channel: "WHATSAPP", externalId: m.from, contact: `+${m.from}`, contactName: name, customerId: customer?.id ?? null, aiEnabled: settings?.aiEnabled ?? false, subject: messageText(m).slice(0, 120) } });
        } else if (name && !conversation.contactName) {
          conversation = await db.conversation.update({ where: { id: conversation.id }, data: { contactName: name } });
        }
        await receiveCustomerMessage(conversation, messageText(m), { externalId: m.id });
      }
    }
  }
}
