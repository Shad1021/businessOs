/** Payment provider adapter. Only server-verified payments may activate a paid plan. */
export type CheckoutInput = { reference: string; amount: number; currency: string; email: string; name: string; description: string; redirectUrl: string };
export type VerifiedPayment = { status: "PAID" | "FAILED" | "PENDING"; amount: number; currency: string; providerRef: string; raw?: unknown };

export interface BillingProvider {
  name: string;
  createCheckout(input: CheckoutInput): Promise<{ checkoutUrl: string }>;
  /** Looks the transaction up with the provider's API — never trusts redirect query parameters. */
  verify(reference: string): Promise<VerifiedPayment>;
  verifyWebhook(headers: Headers, rawBody: string): boolean;
}

/** Flutterwave (cards, MTN/Airtel mobile money in Uganda, bank). https://developer.flutterwave.com */
class FlutterwaveProvider implements BillingProvider {
  name = "flutterwave";
  constructor(private secretKey: string, private webhookHash?: string) {}
  private async call(path: string, init: { method?: string; body?: unknown } = {}) {
    const res = await fetch(`https://api.flutterwave.com/v3${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${this.secretKey}`, "Content-Type": "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => ({}))) as { status?: string; message?: string; data?: Record<string, unknown> };
    if (!res.ok || json.status !== "success") throw new Error(`Flutterwave: ${json.message ?? res.status}`);
    return json.data ?? {};
  }
  async createCheckout(i: CheckoutInput) {
    const data = await this.call("/payments", {
      method: "POST",
      body: { tx_ref: i.reference, amount: i.amount, currency: i.currency, redirect_url: i.redirectUrl, customer: { email: i.email, name: i.name }, customizations: { title: "Business OS", description: i.description }, payment_options: "card,mobilemoneyuganda,banktransfer" },
    });
    return { checkoutUrl: String(data.link) };
  }
  async verify(reference: string): Promise<VerifiedPayment> {
    const data = await this.call(`/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`);
    const status = data.status === "successful" ? "PAID" : data.status === "failed" ? "FAILED" : "PENDING";
    return { status, amount: Number(data.amount), currency: String(data.currency), providerRef: String(data.tx_ref ?? reference), raw: { id: data.id, status: data.status } };
  }
  verifyWebhook(headers: Headers) {
    const sent = headers.get("verif-hash");
    return Boolean(this.webhookHash && sent && sent.length === this.webhookHash.length && sent === this.webhookHash);
  }
}

export function getBillingProvider(): BillingProvider | null {
  if (process.env.BILLING_PROVIDER === "flutterwave" && process.env.FLUTTERWAVE_SECRET_KEY) {
    return new FlutterwaveProvider(process.env.FLUTTERWAVE_SECRET_KEY, process.env.FLUTTERWAVE_WEBHOOK_HASH);
  }
  return null;
}
