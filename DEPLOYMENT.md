# PDFOrbit Production Deployment Guide

## Prerequisites

- Node.js 20 or a compatible LTS release
- npm and `package-lock.json`
- A Next.js-compatible host
- A Supabase project
- A verified production HTTPS origin
- Access to the production hosting environment

## Recommended hosting

PDFOrbit is compatible with Vercel-style Next.js hosting. It can also run on another Next.js-compatible Node.js host that supports server Route Handlers and Proxy/Middleware behavior.

No live deployment should be performed until Supabase environment variables, authentication callbacks and database migrations are verified.

## Environment variables

Configure these variable names only in the hosting provider:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL`

Never expose `SUPABASE_SERVICE_ROLE_KEY` in browser code, public environment variables or logs.

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SITE_URL` are also used by public/Next.js code. The Supabase anon key is intentionally public; the service-role key is not.

Use the safe placeholder file `.env.example` for local setup. Do not commit `.env.local` or any real credential file.

## Supabase setup

Apply migrations in this order through Supabase dashboard SQL Editor or an approved migration process:

1. `supabase/migrations/202612220001_initial_schema.sql`
2. `supabase/migrations/202612220002_phase1_rls_security.sql`
3. `supabase/migrations/202612220003_phase2_phase3_security.sql`
4. `supabase/migrations/202612220004_usage_entitlements.sql`
5. `supabase/migrations/202612260001_fix_usage_accounting.sql`
6. `supabase/migrations/202612270001_harden_usage_accounting.sql`
7. `supabase/migrations/202612280001_harden_admin_deletion.sql`
8. `supabase/migrations/202612280002_account_deletion_recovery.sql`
9. `supabase/migrations/202612280003_serialize_account_deletion_recovery.sql`

Before applying:

- Back up the Supabase database.
- Verify the migration target is not production unless the operator is approved.
- Verify the role tables and initial Free/Premium plan seeds.
- Review RLS policies for profiles, roles, subscriptions, usage, history, contact, feedback and audit tables.
- Confirm that only the server role can execute service-role functions.
- Confirm there is at least one trusted administrator in `user_roles`.
- Apply migrations 7–9 before deploying the matching application routes. In particular, migration 9 must be active before deploying the deletion/recovery routes that use the Auth-pending state.

Do not apply migrations or modify production users/records during a build.

## Authentication callback configuration

Set `NEXT_PUBLIC_SITE_URL` to the exact verified HTTPS origin.

In Supabase Auth URL settings, allow:

- The production callback URL: `<verified-origin>/auth/callback`
- Password recovery redirect: `<verified-origin>/auth/callback?next=/reset-password`
- The local callback URL only for development

Confirm email verification, password recovery, allowed redirect origins and session cookie behavior before launch.

## Build and deployment

Install dependencies:

```bash
npm ci
```

Run static validation:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Start locally:

```bash
npm run dev
```

Start the built application:

```bash
npm start
```

Configure the hosting provider to use:

- Framework: Next.js
- Install command: `npm ci`
- Build command: `npm run build`
- Start command: `npm start`
- Node.js: 20 or compatible

Set all environment variables in the provider dashboard. Do not place secrets in repository variables or build scripts.

## Post-deployment smoke test

- Open `/`, `/tools`, `/membership`, `/privacy`, `/terms`, `/faq` and `/contact`.
- Verify `/robots.txt` and `/sitemap.xml`.
- Verify private routes redirect unauthenticated users.
- Verify `/dashboard` and `/admin` cannot be indexed.
- Test signup, email verification, login, logout and password recovery.
- Verify the auth callback redirects correctly.
- Verify an active admin can access `/admin`.
- Verify an ordinary user cannot access admin routes or role-management APIs.
- Verify usage reservation, completion and refund behavior.
- Verify a PDF tool works locally and never sends document contents to Supabase.
- Verify successful and failed file processing do not charge usage incorrectly.
- Verify generated PDF, TXT, XLSX, DOCX, ZIP and PPTX downloads.
- Verify CSP, HSTS and browser console behavior.
- Verify `/html-to-pdf.worker.js` is served with its restrictive worker-only CSP; preserve that header if a proxy or CDN serves the asset. Test that active HTML is rejected and no external resource requests are made.

## Rollback and recovery

- Keep a database backup before migration or entitlement changes.
- Keep the previous application deployment available for rollback.
- For application-only regressions, redeploy the previous commit.
- For migrations, use a prepared backward-compatible rollback or restore process rather than deleting data destructively.
- Do not reset or recreate the production database for routine failure recovery.
- Revoke and rotate exposed credentials immediately if a secret is ever leaked.

## Monitoring recommendations

Free-first options:

- Hosting build/deployment notifications
- Hosting error logs
- Supabase database/auth logs
- Supabase usage and project health dashboard
- Basic external uptime monitor
- GitHub Actions CI status

Application error monitoring should avoid logging PDF contents or credentials. Use a privacy-preserving, redacted error payload if an external service is later added.
