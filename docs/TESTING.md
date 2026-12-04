# Testing

## Unit tests

```bash
npm test
```

20 tests covering money maths, permissions, CSV injection, upload detection, webhook signatures, encryption, tokens, PDF text, automation conditions and templates, and PDF/DOCX/XLSX extraction and chunking. They need the Prisma client but not a database.

## End-to-end API tests

These run against a **separate test database**. The scripts refuse to run unless `DATABASE_URL` contains `_test`.

```bash
# 1. Create and migrate the test database (once)
export TEST_DB="postgresql://USER:PASS@localhost:5432/businessos_test?schema=public"
DATABASE_URL="$TEST_DB" npx prisma migrate deploy

# 2. Build and start the app against it
npm run build
DATABASE_URL="$TEST_DB" AUTH_SECRET="test-secret-$(openssl rand -hex 16)" APP_URL=http://localhost:3100 npx next start -p 3100

# 3. In another terminal
DATABASE_URL="$TEST_DB" TEST_BASE_URL=http://localhost:3100 npm run test:e2e
```

There are 23 checks: auth, sessions, lockout, password reset, cross-workspace isolation, RBAC, CRM, pipeline, quotation and invoice maths and numbering, PDFs, share links, payments, stock, expenses, chat widget ↔ inbox, knowledge base, document upload/extraction/search, automations, billing guards, cron auth, report exports, and rendering of all 33 dashboard pages.

## AI integration tests

These use a local stand-in for an OpenAI-compatible endpoint (test-only) to exercise the real adapter, tool loop, confirmation gate, support replies and escalation, and cited document Q&A.

```bash
DATABASE_URL="$TEST_DB" AUTH_SECRET=... APP_URL=http://localhost:3100 \
  AI_PROVIDER=openai-compatible AI_BASE_URL=http://localhost:3200/v1 AI_MODEL=stub AI_API_KEY=test \
  npx next start -p 3100
DATABASE_URL="$TEST_DB" TEST_BASE_URL=http://localhost:3100 npx tsx tests/ai-integration.ts
```

## Manual checks with real providers (staging)

1. **Email:** invite a teammate, check the Email log shows `SENT`, and confirm the link works.
2. **AI:** ask the assistant "Which invoices are overdue?", confirm a proposed customer, ask a question about a scanned PDF (OCR).
3. **WhatsApp:** with a Meta test number, send a message from a phone, reply from the inbox, and check Delivered/Read statuses update.
4. **Billing:** with Flutterwave test keys, upgrade to Starter. The plan must activate only after a successful test payment.
5. **Widget:** embed the snippet on a page served from an allowed origin; confirm it is blocked from other origins.
6. **Visual review:** review every page at desktop and phone width.
