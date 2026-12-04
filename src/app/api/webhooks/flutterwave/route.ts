import { NextResponse, type NextRequest } from "next/server";
import { getBillingProvider } from "@/lib/billing/provider";
import { confirmPayment } from "@/lib/billing/service";

/** Flutterwave webhook: authenticated by the verif-hash header, then re-verified against the API. */
export async function POST(request: NextRequest) {
  const provider = getBillingProvider();
  const raw = await request.text();
  if (!provider || provider.name !== "flutterwave" || !provider.verifyWebhook(request.headers, raw)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = JSON.parse(raw) as { data?: { tx_ref?: string } };
    const ref = body.data?.tx_ref;
    if (ref && /^bos_[\w-]{10,60}$/.test(ref)) await confirmPayment(ref);
  } catch (error) {
    console.error("Flutterwave webhook failed", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
