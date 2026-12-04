# Implementation Roadmap

Status as of 2026-12-02. "Completed" means the UI, API, persistence, permissions and error handling exist and are covered by automated tests (unit, end-to-end and/or AI integration). "Blocked" means the code is written but cannot be verified against the real external service without credentials.

| # | Phase | Status | Notes |
|---|---|---|---|
| 0 | Audit | Completed | `docs/IMPLEMENTATION_AUDIT.md` |
| 1 | Foundation & authentication | Completed | Server-side sessions, registration, email verification, login rate limiting and lockout, password reset and change, session list and revoke, account status, workspace create/switch/settings, invitations, roles (Owner/Admin/Manager/Staff), member removal, origin checks, security headers |
| 2 | Sales & CRM | Completed | Customer profiles, archive/restore, notes and contact log, activity, related documents and payments, balances; leads, configurable pipeline, board and list, conversion; products and services, SKU, cost, categories, stock, low-stock alerts |
| 3 | Business documents | Completed | Quotations and invoices with line items, discounts, taxes, gap-free numbering, statuses, PDFs, share links, customer accept/reject, quote-to-invoice; payments (partial, void), receipts and receipt PDFs |
| 4 | Expenses & finance | Completed | Categories, receipts, staff approval, filters, CSV; finance overview separating invoiced, collected and expenses |
| 5 | AI customer support | Completed (AI verified against a protocol stand-in only) | Embeddable widget, shared inbox, assign, close/reopen, notes, human takeover, knowledge base, grounded AI replies with escalation |
| 6 | Document intelligence | Completed (OCR: Blocked) | Upload validation by content, PDF/DOCX/XLSX/CSV/TXT extraction, chunking, full-text search, classification, summary, key details, cited Q&A. OCR for scans uses the AI provider's vision/PDF input, which is untested without a real key |
| 7 | AI business assistant | Completed (Blocked for real-provider verification) | Provider-independent layer (Anthropic, OpenAI-compatible), 16 permission-checked tools, confirmation gate, usage tracking, history. No streaming |
| 8 | Business analytics | Completed | Dashboard, finance, reports with period presets and custom range, CSV exports (6 record types), PDF report, empty states |
| 9 | WhatsApp Business | Blocked (code complete) | Webhook verification, HMAC signature check, inbound messages, statuses, 24-hour window enforcement, templates, encrypted tokens. Needs a Meta app to verify |
| 10 | Automation | Completed | 9 triggers, conditions, 7 actions, recipes, run log, auto-retry that skips completed steps, depth limit and duplicate guard, plan limits, PostgreSQL job queue, cron endpoint and in-process scheduler |
| 11 | Subscriptions & billing | Completed (payments Blocked) | Configurable plans and limits, usage metering and enforcement, downgrade at period end, cancel/resume, renewal grace period, billing history. Flutterwave adapter needs keys to verify |
| 12 | Notifications & email | Completed (delivery Blocked) | In-app notifications, branded templates, outbox with retries and an email log, SMTP/Resend/Postmark adapters. No provider configured here |
| 13 | Security & production readiness | Completed with known gaps | See `docs/SECURITY_REVIEW.md` |
| 14 | UI/UX | Completed | Approved palette, Manrope/Inter, shared shell, responsive layouts, loading/empty/error states, toasts, accessible forms and modals. Not visually reviewed in a browser during this session |

## Not yet implemented

- Streaming AI responses: the assistant returns complete turns.
- A Redis/BullMQ adapter: the PostgreSQL queue is used instead and is suitable for a single region.
- Real-time inbox via WebSocket/SSE: the inbox and widget poll every 4–5 seconds.
- Native mobile-money collection for customer invoices: payments are recorded manually and never claimed as provider-confirmed.
- Two-factor authentication.
- Per-product stock movement ledger: adjustments are recorded in the audit log.

## Suggested next steps

1. Configure SMTP/Resend and an AI key in staging, then run the manual checklist in `docs/TESTING.md`.
2. Connect a Meta test number and verify inbound and outbound WhatsApp.
3. Run a Flutterwave sandbox checkout end to end.
4. Plan the zod 4 / Prisma 7 / Next 16 upgrades that clear the remaining advisories.
5. Add 2FA (TOTP) for owners and administrators.
