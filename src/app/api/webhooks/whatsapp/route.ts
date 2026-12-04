import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth/tokens";
import { handleWebhook, verifySignature } from "@/lib/whatsapp/service";

/** Meta webhook verification handshake. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  // Tolerate the common copy/paste mistakes of surrounding whitespace or quotes from .env.
  const provided = (p.get("hub.verify_token") ?? "").trim().replace(/^["']|["']$/g, "");
  if (p.get("hub.mode") === "subscribe" && expected && safeEqual(provided, expected)) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  // Diagnostic without revealing either token.
  const reason = !expected ? "WHATSAPP_VERIFY_TOKEN is not set on the server" : p.get("hub.mode") !== "subscribe" ? `unexpected hub.mode "${p.get("hub.mode")}"` : `verify token mismatch (received ${provided.length} characters, expected ${expected.length})`;
  console.warn(`WhatsApp webhook verification failed: ${reason}`);
  return new NextResponse("Forbidden", { status: 403 });
}

/** Incoming messages and status updates. Unsigned or wrongly signed payloads are rejected. */
export async function POST(request: NextRequest) {
  if (!process.env.WHATSAPP_APP_SECRET) return NextResponse.json({ error: "WhatsApp webhook not configured." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 1_000_000 || !verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }
  try {
    await handleWebhook(JSON.parse(raw));
  } catch (error) {
    console.error("WhatsApp webhook processing failed", error);
    return NextResponse.json({ error: "Processing failed." }, { status: 500 }); // Meta will retry
  }
  return NextResponse.json({ ok: true });
}
