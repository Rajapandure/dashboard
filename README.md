# PPC Internal CRM & Production Dashboard v2 (Hardened for Live Production)

Security-hardened Next.js 16 + Supabase PostgreSQL dashboard for daily PPC & production tracking.

## Security Upgrades in v2
- **Zero `xlsx` CVEs:** Replaced vulnerable `xlsx@0.18.5` with `exceljs@^4.4.0` (.xlsx) and `papaparse@^5.7.1` (.csv).
- **Strict Nonce-Based CSP:** Uses Next.js 16 `src/proxy.ts` with per-request cryptographic nonces and `'strict-dynamic'` (no `'unsafe-inline'` or `'unsafe-eval'` in production).
- **Mandatory TOTP 2FA (MFA):** Built-in `/mfa` enrollment & verification screen enforcing `aal2` in both `src/proxy.ts` and `src/lib/dal/ppc.ts`.
- **Rate Limiting:** Built-in brute-force and upload rate limiting via `@upstash/ratelimit` (with automatic in-memory fallback if Upstash keys are not set).

## 5-Minute Live Deploy Checklist

### 1. Supabase (Mumbai `ap-south-1`)
1. Create a project in **Mumbai (`ap-south-1`)**.
2. Open **SQL Editor**, paste `supabase/schema.sql`, and click **Run**.
3. Go to **Authentication -> Providers -> Email** and disable public sign-ups (keep invite-only).
4. Go to **Authentication -> Users -> Add User** to create your Admin account.
5. Promote your Admin account in **SQL Editor**:
   ```sql
   UPDATE public.profiles SET role = 'admin', full_name = 'Admin' WHERE id = 'YOUR_USER_UUID';
   ```
6. Enable **Point-in-Time Recovery (PITR)** under **Database -> Backups**.

### 2. Vercel Deployment
1. Unzip and push this folder to a **private** GitHub repository.
2. Import into Vercel and add Production Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `ENFORCE_MFA=true`
   - *(Optional)* `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`
3. Enable **Deployment Protection** on Preview branches in Vercel Settings.
4. Click **Deploy** (`vercel.json` pins serverless functions to Mumbai `bom1`).
