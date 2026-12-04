import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/request";
import { confirmPayment } from "@/lib/billing/service";

/** Provider redirect target. Query params are only used to find the reference; the status is verified server-side. */
export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get("tx_ref") ?? request.nextUrl.searchParams.get("reference");
  let outcome = "pending";
  if (reference && /^bos_[\w-]{10,60}$/.test(reference)) {
    try {
      const payment = await confirmPayment(reference);
      outcome = payment?.status === "PAID" ? "success" : payment?.status === "FAILED" ? "failed" : "pending";
    } catch (error) {
      console.error("Billing verification failed", error);
    }
  }
  return NextResponse.redirect(appUrl(`/dashboard/settings/billing?payment=${outcome}`));
}
