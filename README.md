# Business OS

A multi-tenant business management platform for small and medium-sized businesses in Uganda and East Africa. It covers customers, the sales pipeline, products and stock, quotations, invoices, payments, expenses, a support inbox (website chat and WhatsApp), document intelligence, an AI business assistant, reports, automations and subscriptions.

Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Prisma 6 and PostgreSQL.

## Quick start (local)

Requirements: Node.js 20 or later and PostgreSQL 14 or later.

```bash
npm install
cp .env.example .env            # set DATABASE_URL; AUTH_SECRET is required in production
npx prisma migrate deploy       # applies all migrations (never resets data)
npx prisma generate
npm run db:backfill             # idempotent: default pipeline, plan, categories for older workspaces
npm run dev                     # http://localhost:3000
```

Production:

```bash
npm run build
AUTH_SECRET=... npm start
```

Open http://localhost:3000, create an account, and set up your workspace.

## What works without any external service

Everything in the core product works with only PostgreSQL configured:

- auth, workspaces, team and roles
- CRM, leads, products and stock
- quotations, invoices, payments, receipts and PDFs
- expenses and finance
- the website chat widget and inbox
- document upload, text extraction and search
- reports and CSV/PDF export
- automations, tasks and notifications

These features need credentials, and stay safely disabled, with an on-screen explanation, until you add them:

| Feature | Variables | Without it |
|---|---|---|
| Email delivery | `EMAIL_PROVIDER` + SMTP/Resend/Postmark keys | Emails are stored in the outbox (Settings → Email log) but **not delivered** |
| AI (assistant, support replies, summaries, OCR, Q&A) | `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` (+ `AI_BASE_URL`). For local development without an API key: `AI_PROVIDER=claude-code` uses your logged-in Claude Code session (no OCR; not for customer traffic) | AI screens explain that AI is not configured; chats go to humans |
| WhatsApp | `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` + per-workspace number in Settings | WhatsApp channel unavailable |
| Paid plans | `BILLING_PROVIDER=flutterwave` + keys | Upgrades disabled; plans are never activated without verified payment |
| Object storage | `OBJECT_STORAGE_*` | Files are stored on local disk (`STORAGE_DIR`) |

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint (Next.js rules) |
| `npm test` | Unit tests (Node test runner) |
| `npm run test:e2e` | End-to-end API tests against a running server and a `*_test` database |
| `npm run db:deploy` | Apply migrations |
| `npm run db:backfill` | Idempotent per-workspace defaults |

See [docs/TESTING.md](docs/TESTING.md) for how to run the end-to-end and AI suites safely.

## Documentation

- [docs/IMPLEMENTATION_AUDIT.md](docs/IMPLEMENTATION_AUDIT.md): what existed before this work
- [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md): phase status
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): production setup, cron, backups, monitoring
- [docs/API.md](docs/API.md): HTTP API reference
- [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md): controls, tests and known gaps
- [docs/WHATSAPP.md](docs/WHATSAPP.md): Meta WhatsApp Cloud API setup
- [docs/BILLING.md](docs/BILLING.md): subscription payments setup

## Architecture in one minute

- `src/app/(workspace)`: authenticated pages (server components). The layout resolves the session and the active workspace from the database.
- `src/app/api`: route handlers. Workspace routes use `workspaceRoute(permission, handler)` (`src/lib/http/api.ts`), which authenticates, derives the workspace from membership (never from the client), checks the role permission and normalises errors.
- `src/lib/services`: business logic (CRM, documents, payments, support, analytics…). All queries are scoped by `workspaceId`.
- `src/lib/ai`: provider-independent AI layer (Anthropic or OpenAI-compatible), usage tracking, and the assistant's controlled tools with a confirmation gate.
- `src/lib/jobs`: PostgreSQL-backed job queue (`SKIP LOCKED`) with retries. It runs in-process and from `POST /api/jobs/run`.
- `src/lib/automation`: event → rule → action engine, with run logs, retries and loop guards.
- `prisma/`: schema and incremental migrations.

## AI safety

AI output is clearly labelled. The assistant can only *propose* records (customers, leads, draft quotations, tasks, notes), and the user must confirm each one. It cannot send messages, issue invoices, record payments or delete data. Support replies are grounded only in the workspace's knowledge base and catalogue, and escalate to a human when the AI is unsure. Customer data is never used for training by Business OS. Check your AI provider's data terms.
