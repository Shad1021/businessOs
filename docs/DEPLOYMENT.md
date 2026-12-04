# Deployment Guide

## 1. Requirements

- Node.js 20+ (tested on Node 24)
- PostgreSQL 14+ (tested on 19). The `pg_trgm` extension is not required; full-text search uses built-in `to_tsvector`.
- A long-running Node process (`next start`, for example in Docker, on a VM or a PaaS such as Render or Railway). Serverless also works if an external cron calls the job endpoint (see section 4).
- HTTPS in front of the app. Cookies are `Secure` in production.

## 2. Environment

Copy `.env.example` and set at least:

| Variable | Notes |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_URL` | Public base URL, e.g. `https://app.example.com`. Used in emails, share links, the widget snippet and the CSRF origin allow-list |
| `AUTH_SECRET` | **Required.** `openssl rand -base64 48`. Rotating it signs everyone out |
| `ENCRYPTION_KEY` | **Required if WhatsApp is used.** `openssl rand -base64 32`. Encrypts integration tokens at rest. Changing it makes stored tokens unreadable, so reconnect WhatsApp afterwards |
| `CRON_SECRET` | Required if you use the external cron endpoint |
| `REQUIRE_EMAIL_VERIFICATION` | `true` recommended once email delivery works |

Optional integrations: email, AI, object storage, WhatsApp, billing. See `.env.example` and the specific guides.

Secrets must come from your platform's secret manager. Never commit `.env`; `.gitignore` excludes it.

## 3. Database

```bash
npx prisma migrate deploy   # safe, incremental; never drops data
npx prisma generate
npm run db:backfill         # idempotent defaults for existing workspaces
```

Do **not** run `prisma migrate reset` or `prisma db push --force-reset` against production.

Migration history:

| Migration | Contents |
|---|---|
| `20261127151650_init` … `20261127154232_standard_audit_log` | Original schema |
| `20261202120000_business_os_core` | Additive only: new tables, nullable or defaulted columns, new enum values, and a backfill marking pre-existing users as email-verified |

## 4. Background jobs and scheduling

Jobs (email delivery, document extraction, AI replies, automations, maintenance) are stored in the `Job` table and claimed with `FOR UPDATE SKIP LOCKED`, so several app instances can process them safely.

- **Long-running server (default):** `src/instrumentation-node.ts` ticks every minute and jobs also run right after the request that queued them. No extra setup.
- **Serverless or multiple instances:** set `JOBS_INLINE=false` and call the cron endpoint every minute:

  ```bash
  curl -X POST https://app.example.com/api/jobs/run -H "Authorization: Bearer $CRON_SECRET"
  ```

Hourly maintenance marks overdue invoices and expired quotations (firing `invoice.overdue` automations) and re-queues failed emails. Daily maintenance sends follow-up and task reminders, applies subscription changes, and prunes sessions, tokens and old jobs.

Redis is not required. `REDIS_URL` is reserved for a future BullMQ adapter.

## 5. File storage

By default, files go to `STORAGE_DIR` (default `./storage`, mode 0600). Use a persistent volume and include it in backups. For multiple instances, configure S3-compatible storage (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO):

```
OBJECT_STORAGE_ENDPOINT=https://<account>.r2.cloudflarestorage.com
OBJECT_STORAGE_REGION=auto
OBJECT_STORAGE_BUCKET=business-os
OBJECT_STORAGE_ACCESS_KEY=...
OBJECT_STORAGE_SECRET_KEY=...
```

The bucket must be **private**; files are streamed through the app after a permission check. The S3 adapter (SigV4, path-style) has not been tested against a live bucket in this repository. Verify uploads and downloads in staging.

## 6. Email

Choose one provider:

- SMTP: `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`
- Resend: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`
- Postmark: `EMAIL_PROVIDER=postmark`, `POSTMARK_SERVER_TOKEN`

Set `EMAIL_FROM` to a verified sender with SPF/DKIM configured. Delivery status is visible in Settings → Email log.

## 7. AI provider

- Anthropic: `AI_PROVIDER=anthropic`, `AI_API_KEY`, optional `AI_MODEL` (default `claude-sonnet-5-5`). Supports scanned-PDF OCR.
- OpenAI-compatible (OpenAI, Azure OpenAI, OpenRouter, Ollama…): `AI_PROVIDER=openai-compatible`, `AI_BASE_URL` (e.g. `https://api.openai.com/v1`), `AI_MODEL`, `AI_API_KEY`. Image OCR works with vision models; scanned PDFs need Anthropic.

AI calls are counted per workspace against the plan's monthly AI limit.

## 8. Docker (example)

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
```

Mount a volume at `/app/storage` if you use local file storage.

## 9. Monitoring

- Health check: `GET /api/health`.
- Watch the logs for `Unhandled API error`, `Job … failed`, `AI … failed` and `WhatsApp webhook processing failed`.
- Useful queries:
  - Jobs stuck in `FAILED`: `SELECT type, "lastError", count(*) FROM "Job" WHERE status='FAILED' GROUP BY 1,2;`
  - Emails not delivered: `SELECT status, count(*) FROM "EmailMessage" GROUP BY 1;`
  - Automation failures: `SELECT count(*) FROM "AutomationRun" WHERE status='FAILED' AND "startedAt" > now() - interval '1 day';`
- Add an uptime monitor on `/api/health` and an error tracker (e.g. Sentry) if desired. None is bundled.

## 10. Backups

- PostgreSQL: run a daily `pg_dump -Fc` (or use managed point-in-time recovery). Test a restore monthly.
- Files: back up `STORAGE_DIR` or enable bucket versioning.
- Keep `AUTH_SECRET` and `ENCRYPTION_KEY` in your secret manager. Without `ENCRYPTION_KEY`, stored WhatsApp tokens cannot be decrypted.

## 11. Go-live checklist

- [ ] `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` set; `APP_URL` uses https
- [ ] `npx prisma migrate deploy` succeeded; `npm run db:backfill` run
- [ ] Email provider configured; test by inviting a teammate
- [ ] `REQUIRE_EMAIL_VERIFICATION=true`
- [ ] File storage persistent and backed up
- [ ] Cron configured if `JOBS_INLINE=false`
- [ ] Optional: AI, WhatsApp (docs/WHATSAPP.md), billing (docs/BILLING.md)
- [ ] Database backups scheduled and restore-tested
