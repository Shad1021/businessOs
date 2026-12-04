# Security Review

Review date: 2026-12-02. Scope: the full application after this implementation pass. Method: code review of every route and service, plus automated tests (`tests/unit`, `tests/e2e.ts`, `tests/ai-integration.ts`).

## Controls in place

### Authentication and sessions
- bcrypt (cost 12) password hashing. Password policy: 10+ characters, with a letter and a number.
- Sessions are database rows referenced by an HS256-signed httpOnly cookie (`SameSite=Lax`, `Secure` in production, 30 days). Each request re-validates the session (revoked, expired, user status). Logout, password change and password reset revoke sessions. *Tested: a stolen cookie fails after logout; reset revokes old sessions.*
- `AUTH_SECRET` is mandatory in production (the server refuses to start without it). *Observed during testing.*
- Login lockout: 5 failed attempts per email or 30 per IP in 15 minutes. Unknown emails still run a full bcrypt compare to prevent timing-based account discovery. *Tested.*
- Rate limits are stored in PostgreSQL, so they work across instances: registration, password reset, verification, uploads, invitations, widget, assistant, share links.
- Email verification and password reset tokens are 256-bit random values. Only their SHA-256 hash is stored; they are single-use and short-lived. Forgot-password never reveals whether an account exists. *Tested.*
- Optional hard enforcement of email verification (`REQUIRE_EMAIL_VERIFICATION=true`).

### Multi-tenancy and authorization
- The workspace is always resolved on the server from `WorkspaceMember`. No endpoint accepts a workspace ID from the client except `switch`, which checks membership. *Tested.*
- Every query in `src/lib/services` filters by `workspaceId`. Records from another workspace return **404**, so they cannot be enumerated. *Tested for customers, leads, products, quotations, invoices, payments, expenses, files, document search, inbox conversations, knowledge entries, automations and assistant actions.*
- Role-based permissions are enforced in `workspaceRoute()` and inside services (e.g. archiving, expense ownership, role escalation rules, keeping at least one owner). *Tested: staff cannot record payments, invite members or change settings.*
- Foreign references in request bodies (customerId, productId, assigneeId, categoryId, receiptFileId…) are validated against the caller's workspace before use.

### Input and output handling
- All bodies and queries are validated with zod. Errors return field messages, never stack traces. Unknown errors return a generic 500 and are logged on the server.
- Monetary maths uses `Prisma.Decimal` (no floating point). Totals are always computed on the server.
- CSV exports neutralise formula injection (`= + - @`). *Unit tested.*
- PDF generation uses pdf-lib with standard fonts. Text is sanitised to WinAnsi; no HTML rendering or remote fetches.
- React escapes all output. The assistant's Markdown renderer builds React elements (no `dangerouslySetInnerHTML`) and only links to internal paths. The widget frame uses `textContent` only.
- Automation templates resolve own properties only (no prototype access). *Unit tested.*

### CSRF, headers and framing
- Non-GET `/api` requests must carry a same-origin `Origin` (or `Referer`). Webhooks, widget and cron are exempt and authenticated by signature or token. *Tested.*
- Headers: CSP (`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and HSTS in production. `X-Powered-By` is removed.
- The widget frame has its own nonce-based CSP, with `frame-ancestors` limited to the workspace's allowed origins.

### Files
- Type is detected from magic bytes, not the extension or the client's MIME type. Allow-list per purpose. Macro-enabled OOXML (`vbaProject.bin`) is rejected. Size limit applies. *Tested: an HTML file disguised as a PDF is rejected.*
- Storage keys are generated on the server; local paths are checked against the storage root.
- Downloads are sent with `Content-Disposition: attachment` (inline only for images and PDFs), `nosniff` and `CSP: sandbox`.
- Extraction never executes content. The ZIP reader reads only named XML entries and caps decompressed size (zip-bomb protection). pdf.js runs with `isEvalSupported: false`.

### Webhooks and integrations
- WhatsApp: HMAC-SHA256 signature check with a timing-safe compare. Requests are rejected when the app secret is missing. Inbound processing is idempotent on message IDs. *Unit tested.*
- Flutterwave: the `verif-hash` header is checked, **and** every payment is re-verified with the provider's API (amount and currency checked) before a plan is activated. Redirect query parameters are never trusted. *Tested: a forged success redirect does not activate a plan.*
- Integration tokens are encrypted with AES-256-GCM (`ENCRYPTION_KEY`) and never returned to the browser. *Unit tested, including tamper detection.*

### AI
- Assistant tools run under the user's role. Write operations become pending actions that need explicit confirmation, are re-authorised at execution time, run at most once, and are audited. There are no tools for sending messages, payments or deletions. *Tested.*
- Prompts treat document and customer text as data. Support replies use only workspace knowledge and catalogue data, and escalate when unsure. *Tested with a protocol stand-in.*
- Provider failures map to 502/504 without leaking details. *Tested.*

### Financial integrity
- Invoice rows are locked (`SELECT … FOR UPDATE`) when recording or voiding payments. Overpayment and currency mismatch are rejected. Issued documents are immutable (cancel instead). Numbering uses an atomic upsert sequence. *Tested.*
- Customers and products are archived, never deleted. Drafts are the only deletable documents.

### Audit
- `AuditLog` covers workspace, member, invitation, customer, lead, product, stock, document, payment, expense, file, support, WhatsApp, automation, billing and AI-confirmation events. Admins can view it in Settings → Audit log.

## Known gaps and recommendations

| Severity | Item | Recommendation |
|---|---|---|
| Medium | Dependency advisories remain: `zod` < 4.6.6 (memory exhaustion with oversized constrained collections), `postcss` (via Next), `effect` and `deepmerge-ts` (via Prisma config tooling), and `next` (moderate). The critical `cross-spawn` advisory was fixed with `npm audit fix`. The remaining fixes need major upgrades (zod 4, Prisma 7, Next 16). | Plan the upgrades. Request size is already bounded (`maxLength` on strings, `.max()` on arrays, upload limits), which limits the zod exposure. |
| Medium | No two-factor authentication. | Add TOTP for owners and admins. |
| Medium | CSP allows `'unsafe-inline'` scripts (required by Next.js without nonces). | Move to nonce-based CSP via middleware. |
| Low | Rate limiting and the job queue use PostgreSQL. Fine for moderate traffic; very high volume may need Redis. | Monitor the size of `RateLimitHit`; it is pruned daily. |
| Low | The inbox and widget poll every 4–5 seconds. | Consider SSE when traffic grows. |
| Low | The local-disk storage adapter is single-server. | Use S3-compatible storage for multiple instances. |
| Info | Email, AI, WhatsApp and Flutterwave have not been exercised against the real providers in this environment. | Verify each in staging before launch (see docs/TESTING.md). |
| Info | Development fallback secrets are used when `AUTH_SECRET`/`ENCRYPTION_KEY` are unset outside production. | Always set both in every shared environment. |
