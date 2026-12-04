# Subscriptions & Billing Setup

## Plans

Defined in `src/lib/billing/plans.ts`. Default prices are in UGX per 30 days:

| Plan | Price | Members | Customers | AI requests/mo | Documents | Conversations/mo | Automations | WhatsApp | Storage |
|---|---|---|---|---|---|---|---|---|---|
| Free | 0 | 2 | 50 | 30 | 10 | 50 | No | No | 100 MB |
| Starter | 25,000 | 2 | 500 | 200 | 100 | 500 | 500 runs/mo | No | 1 GB |
| Growth | 65,000 | 8 | 5,000 | 1,500 | 1,000 | 5,000 | 10,000 runs/mo | Yes | 5 GB |
| Business | 150,000 | 25 | Unlimited | 6,000 | Unlimited | Unlimited | Unlimited | Yes | 25 GB |

These are starting prices to test with pilot businesses, not validated market prices. "Growth" is stored as the `PROFESSIONAL` plan code. Limits only block *adding* more records; existing customers, invoices and documents always stay viewable and exportable.

Override any of these without code changes:

```
PLAN_CONFIG_JSON='{"STARTER":{"monthlyPrice":90000,"limits":{"customers":2000}}}'
```

Limits are enforced on the server: adding members or customers, uploads, storage, AI calls, new conversations and automation runs. A blocked request returns HTTP 402 with an explanation.

## Payment provider: Flutterwave

Flutterwave supports MTN and Airtel Mobile Money in Uganda, cards and bank transfer.

```
BILLING_PROVIDER=flutterwave
FLUTTERWAVE_SECRET_KEY=FLWSECK-...
FLUTTERWAVE_WEBHOOK_HASH=<the secret hash you set in the Flutterwave dashboard>
```

In the Flutterwave dashboard, set the webhook URL to `https://YOUR_APP_URL/api/webhooks/flutterwave` with the same secret hash.

**Status:** the adapter is implemented but **not tested against Flutterwave** in this repository. Run a sandbox (test keys) payment end to end before going live.

## Flow and guarantees

1. The owner chooses an upgrade, and a `BillingPayment` row is created as `PENDING` with a unique reference (`bos_<uuid>`).
2. The user pays on Flutterwave's hosted checkout.
3. Business OS **calls Flutterwave's verify API** on the redirect (`/api/billing/return`) and on the webhook. It never trusts query parameters.
4. The plan is activated only if the provider reports `successful` **and** the currency matches **and** the amount is at least the plan price. Activation is idempotent.
5. A failed or short payment marks the attempt `FAILED` and leaves the plan unchanged.

Other rules:

- **Downgrades and cancellation** take effect at the end of the paid period. Owners can resume before then.
- **Renewal** needs a new payment, since no cards are stored. At period end the subscription becomes `PAST_DUE`, the owner is notified, and after a 7-day grace period the workspace returns to Free. Data is never deleted.
- Only workspace **owners** can change the plan.

## Adding another provider

Implement `BillingProvider` in `src/lib/billing/provider.ts`: `createCheckout`, `verify` (server-side lookup) and `verifyWebhook`. Then register it in `getBillingProvider()`.
