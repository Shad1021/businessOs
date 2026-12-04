# Business OS HTTP API

All endpoints live under `/api`. Request and response bodies are JSON unless noted.

## Conventions

- **Authentication:** an httpOnly session cookie (`businessos_session`), issued by `/api/auth/login` or `/api/auth/register`. Every request is validated against the `Session` table, so revoked or expired sessions return 401.
- **Workspace:** derived on the server from the user's membership and the session's active workspace. Clients never send a workspace ID. Switch with `POST /api/workspace/switch`.
- **CSRF:** non-GET requests must come from the app's own origin (`Origin`/`Referer` check). Webhook, widget and cron routes are exempt and authenticate in other ways.
- **Envelope:** success is `{ "ok": true, "data": … }`, and list endpoints add `"pagination": { page, limit, total, pages }`. Errors are `{ "ok": false, "error": "message", "details"?: { field: [messages] } }`.
- **Status codes:**

  | Code | Meaning |
  |---|---|
  | 400 | Validation error |
  | 401 | Not signed in |
  | 402 | Plan limit reached |
  | 403 | Role not permitted, or cross-origin request |
  | 404 | Not found, including records in another workspace |
  | 409 | Conflict |
  | 413 / 415 | Upload too large / unsupported type |
  | 429 | Rate limited |
  | 502 / 503 / 504 | External service unavailable / not configured / timed out |
  | 500 | Unexpected error (no internal details are returned) |

- **Pagination:** `?page=1&limit=20`, with a maximum limit of 100 (200 for leads and products).
- **Roles:** `OWNER > ADMIN > MANAGER > STAFF`. The permission column below refers to `src/lib/auth/permissions.ts`:
  - `workspace.view`, `customers.write`, `leads.write`, `documents.write`, `expenses.write`, `support.reply`, `files.write`, `tasks.write`, `ai.use`: everyone
  - `customers.archive`, `pipeline.manage`, `products.write`, `documents.cancel`, `payments.record`, `expenses.approve`, `finance.view`, `reports.view`, `files.delete`: Manager and above
  - `workspace.manage`, `members.manage`, `payments.void`, `support.manage`, `automations.manage`, `integrations.manage`, `audit.view`: Admin and above
  - `billing.manage`: Owner only

## Auth & account

| Method & path | Auth | Body / query | Notes |
|---|---|---|---|
| `POST /api/auth/register` | public, 10/h per IP | `{ name, email, password }` | Password: 10+ characters, with a letter and a number. Sends a verification email |
| `POST /api/auth/login` | public | `{ email, password }` | Locks after 5 failures per email (or 30 per IP) in 15 min. Returns `{ next }` |
| `POST /api/auth/logout` | session | — | Revokes the server-side session |
| `POST /api/auth/verify-email` | public | `{ token }` | Single use, 24 h |
| `POST /api/auth/resend-verification` | session | — | 3/h |
| `POST /api/auth/forgot-password` | public | `{ email }` | Always returns 200 (no account enumeration) |
| `POST /api/auth/reset-password` | public | `{ token, password }` | Single use, 1 h. Revokes all sessions |
| `PATCH /api/account` | session | `{ name }` | |
| `POST /api/account/password` | session | `{ currentPassword, newPassword }` | Signs out other sessions |
| `GET /api/account/sessions` | session | — | Active sessions; `current` flag |
| `DELETE /api/account/sessions` | session | — | Sign out all other devices |
| `DELETE /api/account/sessions/:id` | session | — | Sign out one device |

## Workspace & team

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/workspace` | member | `{ workspace: { name, currency }, data: full settings + role }`. The original response shape is preserved |
| `POST /api/workspace` | session | `{ name, industry?, currency?, phone?, additional? }`. Creates a workspace with defaults |
| `PATCH /api/workspace` | workspace.manage | Profile, currency, timezone, tax ID, default tax rate, payment terms, footer, number prefixes |
| `POST /api/workspace/switch` | session | `{ workspaceId }`. Must be a member |
| `GET /api/workspace/members` | workspace.view | |
| `PATCH /api/workspace/members/:id` | members.manage | `{ role }`. Admins cannot manage owners or admins; at least one owner is always kept |
| `DELETE /api/workspace/members/:id` | members.manage, or self (leave) | |
| `GET/POST /api/workspace/invitations` | members.manage | `{ email, role }`. Emails a 7-day single-use link; counts toward the plan's member limit |
| `DELETE /api/workspace/invitations/:id` | members.manage | Revoke |
| `POST /api/invitations/accept` | session | `{ token }`. The signed-in email must match the invitation |

## CRM

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/crm/customers` | workspace.view | `search, type, status=active\|archived\|all, sort=newest\|oldest\|name, page, limit` |
| `POST /api/crm/customers` | customers.write | `{ name, type?, email?, phone?, company?, address?, taxId?, notes?, ownerId? }` |
| `GET /api/crm/customers/:id` | workspace.view | `?include=profile` adds documents, payments, balances, activity, conversations |
| `PATCH /api/crm/customers/:id` | customers.write | Any fields; `{ archived: true\|false }` needs customers.archive |
| `DELETE /api/crm/customers/:id` | customers.archive | **Archives** (records are never hard-deleted) |
| `POST /api/crm/customers/:id/notes` | customers.write | `{ body }` |
| `POST /api/crm/customers/:id/contact` | customers.write | `{ channel: NOTE\|CALL\|MEETING\|EMAIL\|WHATSAPP\|SMS\|OTHER, body }`. Updates `lastContactedAt` (except NOTE) |
| `GET/POST /api/crm/leads` | view / leads.write | `search, status=open\|won\|lost\|all, stageId, priority, assignedToId, due=overdue\|today\|week` |
| `GET/PATCH/DELETE /api/crm/leads/:id` | view / leads.write / pipeline.manage | Changing `stageId` sets the status from the stage |
| `POST /api/crm/leads/:id/convert` | customers.write | Creates or links a customer and marks the lead won. Idempotent |
| `POST /api/crm/leads/:id/notes` | leads.write | `{ body, type }` |
| `GET /api/crm/stages` | workspace.view | |
| `POST /api/crm/stages` | pipeline.manage | `{ name, status, probability }` |
| `PUT /api/crm/stages` | pipeline.manage | `{ ids: [...] }` reorders |
| `PATCH /api/crm/stages/:id` | pipeline.manage | |
| `DELETE /api/crm/stages/:id?moveTo=` | pipeline.manage | Moves leads first |

## Products

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/products` | workspace.view | `search, type, category, status, stock=low` |
| `POST /api/products` | products.write | `{ type, name, sku?, price, costPrice?, currency?, taxRate?, category?, unit?, trackInventory?, stockQuantity?, lowStockThreshold? }` |
| `GET/PATCH /api/products/:id` | | |
| `DELETE /api/products/:id` | products.write | Archives |
| `POST /api/products/:id/stock` | products.write | `{ delta, reason }`. Audited; emits `product.low_stock` on crossing the threshold |

## Quotations & invoices

The same shape for `/api/quotations` and `/api/invoices`:

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/{kind}` | workspace.view | `search, status, customerId, from, to`. Invoice statuses also accept `OPEN` and `OVERDUE` (computed from the due date) |
| `POST /api/{kind}` | documents.write | `{ customerId, title?, currency?, issueDate?, dueDate?, notes?, terms?, lines: [{ productId?, description, quantity, unitPrice, discountRate?, taxRate? }] }`. Totals are computed on the server (discount before tax, 2 dp half-up). Creates a **draft** |
| `GET /api/{kind}/:id` | workspace.view | Includes line items, payments and `balance` |
| `PUT /api/{kind}/:id` | documents.write | Drafts only |
| `DELETE /api/{kind}/:id` | documents.write | Drafts only |
| `POST /api/{kind}/:id/actions` | documents.write (cancel: documents.cancel) | `{ action, message?, reason? }`, described below |
| `GET /api/{kind}/:id/pdf` | workspace.view | `?inline=1` |

Actions:

- `finalize`: assigns a gap-free number (`QT-2026-0001`, `INV-…`) and a share token. Issuing an invoice deducts stock.
- `email`: finalizes if needed and queues an email with the share link.
- `cancel`: keeps the record. Invoices with payments must have them voided first; cancelling restores stock.
- `accept` / `reject`: quotations only.
- `convert`: quotation to draft invoice; idempotent.

## Payments & receipts

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/payments` | workspace.view | `search, method, status, from, to` |
| `POST /api/payments` | payments.record | `{ invoiceId?, customerId?, amount, currency?, method: CASH\|BANK_TRANSFER\|MOBILE_MONEY\|CARD\|CHEQUE\|OTHER, paidAt?, reference?, notes? }`. The invoice row is locked; overpayment and currency mismatch are rejected; invoice status is updated. A manually recorded payment is never marked provider-verified |
| `GET /api/payments/:id` | workspace.view | |
| `POST /api/payments/:id/void` | payments.void | `{ reason }`. Restores the invoice balance |
| `GET /api/payments/:id/receipt` | workspace.view | Receipt PDF |
| `POST /api/payments/:id/email` | payments.record | Emails a signed receipt link |

## Expenses

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/expenses` | workspace.view | `search, categoryId, status, from, to`. Includes totals by currency |
| `POST /api/expenses` | expenses.write | `{ description, amount, currency?, spentAt, method, vendor?, reference?, categoryId?, receiptFileId? }`. Staff expenses are `PENDING` |
| `PATCH/DELETE /api/expenses/:id` | expenses.write | Staff: only their own pending expenses |
| `POST /api/expenses/:id/review` | expenses.approve | `{ decision: APPROVED\|REJECTED }` |
| `GET/POST /api/expenses/categories` | view / expenses.approve | |
| `GET /api/expenses/export` | finance.view | CSV |

## Files & document intelligence

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/files` | workspace.view | `purpose, search` |
| `POST /api/files` | files.write | multipart: `file`, `purpose=DOCUMENT\|EXPENSE_RECEIPT\|LOGO`. Type is detected from content; macro-enabled Office files are rejected; max `MAX_UPLOAD_MB`. Documents are queued for extraction |
| `GET /api/files/:id` | workspace.view | Metadata and extraction status |
| `POST /api/files/:id` | files.write | Re-run extraction |
| `DELETE /api/files/:id` | files.delete | |
| `GET /api/files/:id/download` | workspace.view | `?inline=1` for images and PDFs. Served with `nosniff` and a sandbox CSP |
| `GET /api/documents/search?q=` | workspace.view | Full-text search over extracted text |
| `POST /api/documents/ask` | ai.use | `{ question, fileIds? }` returns `{ answer, sources: [{ n, fileId, fileName, page, section, excerpt }] }` |

## Support inbox & widget

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/inbox/conversations` | support.reply | `status, channel, mine=1, escalated=1` |
| `GET /api/inbox/conversations/:id` | support.reply | Full thread, including internal notes; marks it read |
| `PATCH /api/inbox/conversations/:id` | support.reply | `{ status?, assignedToId?, aiEnabled?, customerId? }` |
| `POST /api/inbox/conversations/:id/messages` | support.reply | `{ body, internal? }`. A reply turns off AI (human takeover); WhatsApp replies are sent through Meta |
| `POST /api/inbox/conversations/:id/customer` | customers.write | Create a customer from the captured contact |
| `POST /api/inbox/conversations/:id/template` | support.reply | `{ name, language, parameters[] }` (WhatsApp) |
| `GET/PATCH /api/support/settings` | support.manage | `{ widgetEnabled, aiEnabled, greeting, allowedOrigins[], regenerateKey }` |
| `GET/POST /api/support/knowledge` | view / support.manage | `{ kind, title, content }` |
| `PATCH/DELETE /api/support/knowledge/:id` | support.manage | |
| `GET /api/widget/:key` | public | Name and greeting |
| `POST /api/widget/:key/conversations` | public, 5/h per IP | `{ name?, email?, phone?, message }` returns `{ token }` |
| `GET /api/widget/:key/messages?after=` | header `x-visitor-token` | Public messages only (internal notes are never returned) |
| `POST /api/widget/:key/messages` | public, 30/5 min | `{ token, body }` |
| `POST /api/widget/:key/contact` | public | `{ token, name?, email?, phone? }` |
| `GET /widget/:key` | public | The chat frame (HTML, nonce CSP, `frame-ancestors` from allowed origins) |
| `GET /widget.js` | public | Embed script: `<script src="APP_URL/widget.js" data-key="KEY" async></script>` |

## AI assistant

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/assistant/conversations` | ai.use | The user's own conversations |
| `POST /api/assistant/conversations` | ai.use, 40/10 min | `{ message, conversationId? }` returns `{ conversationId, proposedActionIds }` |
| `GET /api/assistant/conversations/:id` | ai.use | Items and proposed actions |
| `DELETE /api/assistant/conversations/:id` | ai.use | |
| `POST /api/assistant/actions/:id` | ai.use | `{ decision: confirm\|reject }`. Permissions are re-checked; executes at most once |

## Analytics & reports

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/reports/export?kind=` | reports.view | `kind=invoices\|quotations\|payments\|expenses\|customers\|leads`; `period=today\|week\|month\|last_month\|quarter\|year\|custom&from&to`. CSV with formula-injection protection |
| `GET /api/reports/pdf` | reports.view | Same period parameters |

## Automations, tasks & notifications

| Method & path | Permission | Notes |
|---|---|---|
| `GET/POST /api/automations` | automations.manage | `{ name, trigger, conditions[], actions[], enabled }`. Triggers and actions are listed in `src/lib/automation/{events,engine}.ts` |
| `PATCH/DELETE /api/automations/:id` | automations.manage | |
| `POST /api/automations/runs/:id/retry` | automations.manage | Failed runs only |
| `GET/POST /api/tasks` | view / tasks.write | `status, mine=1` |
| `PATCH/DELETE /api/tasks/:id` | tasks.write | |
| `GET/POST /api/notifications` | member | `POST { ids? }` marks as read |

## Billing

| Method & path | Permission | Notes |
|---|---|---|
| `GET /api/billing` | workspace.view | Subscription, usage, plans, history |
| `POST /api/billing/checkout` | billing.manage | `{ plan }` returns `{ checkoutUrl }`. 503 if no provider is configured |
| `POST /api/billing/change` | billing.manage | Downgrade at period end |
| `POST /api/billing/cancel` | billing.manage | |
| `POST /api/billing/resume` | billing.manage | |
| `GET /api/billing/return` | public | Provider redirect; verifies on the server |

## Webhooks, jobs & public sharing

| Method & path | Auth | Notes |
|---|---|---|
| `GET /api/webhooks/whatsapp` | verify token | Meta handshake |
| `POST /api/webhooks/whatsapp` | `X-Hub-Signature-256` | Messages and statuses |
| `POST /api/webhooks/flutterwave` | `verif-hash` | Re-verified with the provider API |
| `POST /api/jobs/run` | `Authorization: Bearer CRON_SECRET` | Schedules maintenance and processes jobs |
| `GET /api/share/:token/pdf` | share token | Issued documents only |
| `POST /api/share/:token/respond` | share token | `{ decision: ACCEPTED\|REJECTED }` (quotations) |
| `GET /api/share/receipt/:token` | HMAC token | Receipt PDF |
| `GET /api/health` | public | Liveness |
