# Business OS — SaaS starter

An AI-enabled SME operations platform foundation. This repository is a starter scaffold, not a production-ready or fully integrated SaaS.

## Included
- Next.js App Router + TypeScript structure
- Initial landing page and workspace dashboard shell
- Prisma/PostgreSQL multi-tenant domain schema
- CRM customers and leads, products, business documents, conversations/messages, workspace membership and audit log models
- AI provider adapter boundary
- Workspace authorization boundary placeholder
- Health endpoint and environment template

## Run locally
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Run `npm install`
4. Run `npx prisma generate`
5. Run `npx prisma migrate dev --name init`
6. Run `npm run dev`

## Before production
Implement authentication and tenant membership enforcement; never trust a client-provided workspace ID. Add schema validation, rate limiting, audit trails, secure file uploads, background jobs, webhook signature verification, secrets management, backups, monitoring, tests and provider-specific integrations.

## Suggested build order
1. Authentication, workspace onboarding, roles and tenant isolation
2. Customer CRM and lead pipeline
3. Document templates, numbering, PDF generation and status workflow
4. AI assistant with tool permissions and human approval gates
5. Website chat widget and inbox
6. WhatsApp Business API webhook/send integration
7. PDF upload, extraction and AI summarization
8. Analytics and scheduled reports
9. Subscription billing, usage limits and administration

## AI safety design
AI-generated quotes, invoices and messages should be drafts until validated. Require explicit user confirmation before sending messages, issuing financial documents, changing records or initiating payments. Keep tenant data isolated and do not train models on customer data without explicit consent.
