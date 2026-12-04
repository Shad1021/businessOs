# WhatsApp Business Platform (Cloud API) Setup

Business OS uses the official Meta WhatsApp Business Platform (Cloud API). One Meta app receives webhooks for every workspace; each workspace connects its own phone number and token in **Settings → WhatsApp**.

**Status:** the integration is code-complete and unit-tested (signature verification, token encryption), but it has **not been tested against Meta** in this repository. Verify it with a Meta test number before going live.

## 1. Meta configuration (once per installation)

1. Create an app at https://developers.facebook.com (type: Business) and add the **WhatsApp** product.
2. In **App settings → Basic**, copy the **App secret** into `WHATSAPP_APP_SECRET`.
3. Choose a random verify token (`openssl rand -hex 24`) and set `WHATSAPP_VERIFY_TOKEN`.
4. In **WhatsApp → Configuration → Webhook**:
   - Callback URL: `https://YOUR_APP_URL/api/webhooks/whatsapp`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the **messages** field.
5. Set `ENCRYPTION_KEY` (`openssl rand -base64 32`). Access tokens are stored with AES-256-GCM.

## 2. Per-workspace connection

1. In Meta Business Manager, add the business phone number to the WhatsApp Business Account.
2. Create a **System User** with access to the WhatsApp account and generate a **permanent token** with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
3. In Business OS → Settings → WhatsApp, enter the **Phone number ID**, the optional **WhatsApp Business Account ID**, and the token. Business OS verifies them with the Graph API before saving. The token is never returned to the browser.

## 3. Behaviour

- **Inbound:** each payload's `X-Hub-Signature-256` is verified against the app secret, and unsigned or invalid requests are rejected. Messages are routed to the workspace by `phone_number_id`, matched to customers by phone, de-duplicated by Meta message ID, and placed in the shared inbox.
- **AI replies:** if enabled in Support settings, the AI answers from the knowledge base and escalates to a human when unsure.
- **Outbound:** agent and AI replies are sent through `POST /{phone_number_id}/messages`. A message is marked **Sent** only after Meta accepts it. **Delivered**, **Read** and **Failed** come from Meta's status webhooks.
- **24-hour rule:** free-form replies are allowed only within 24 hours of the customer's last message. Outside that window, Business OS refuses to send and asks for an **approved template** (inbox → "Send an approved template").
- Failed sends are shown on the message with Meta's error and recorded on the account (`lastError`).

## 4. Testing on localhost

Meta can only deliver webhooks to a public HTTPS URL, so expose your local server with a tunnel:

```bash
brew install cloudflared                      # or: brew install ngrok
cloudflared tunnel --url http://localhost:3000   # prints https://<random>.trycloudflare.com
```

1. Use `https://<tunnel>/api/webhooks/whatsapp` as the callback URL in Meta, with your `WHATSAPP_VERIFY_TOKEN`.
2. Meta's test phone number can only message recipients you add under **WhatsApp → API Setup → To** (up to 5 numbers).
3. The temporary access token from API Setup expires after 24 hours. Reconnect in Settings → WhatsApp when it does, or use a System User token.
4. The Free plan does not include WhatsApp. For local testing, `.env` can override this with `PLAN_CONFIG_JSON='{"FREE":{"features":{"whatsapp":true}}}'`. Remove that line in production.
5. Free tunnel URLs change on every restart, so update the callback URL in Meta each time.

## 5. Environment variables

| Variable | Purpose |
|---|---|
| `WHATSAPP_VERIFY_TOKEN` | Webhook verification handshake |
| `WHATSAPP_APP_SECRET` | Webhook signature verification (required; without it webhooks return 503) |
| `WHATSAPP_GRAPH_VERSION` | Graph API version, default `v21.0` |
| `ENCRYPTION_KEY` | Encrypts stored access tokens |

`WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` from the original template are not used by the multi-tenant integration.

WhatsApp requires the Starter plan or higher (`features.whatsapp`).
