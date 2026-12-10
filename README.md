# GilgitWheels

Mobile-first car marketplace for Gilgit-Baltistan and the north. Every ad shows its paperwork status (custom-paid, NCP, GB temporary registration…) and where the car may be driven. The product spec is in `spec (3).md`.

**Stack:** Next.js 16 (App Router, Cache Components) · Tailwind 4 · Supabase (Postgres + RLS, phone auth, storage) · Vercel.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in Supabase URL + publishable key
npm run dev                  # http://localhost:3000 → redirects to /en or /ur
```

Without `.env.local` the site still runs; the login page reports that sign-in is not set up. Set `NEXT_PUBLIC_SITE_URL` so WhatsApp messages link back to the ad.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build (type-checks too) |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (vitest): phone parsing, price formatting, validation, error mapping |
| `npm run test:db` | Runs the migration + seed in PGlite (Postgres in WASM) and checks RLS policies and triggers as different users. No database or Docker needed. |

## Supabase setup (once per environment: staging, production)

1. Create a project at supabase.com (region closest to Pakistan, e.g. Mumbai or Singapore).
2. Link and push the schema:
   ```bash
   npx supabase init        # creates supabase/config.toml; keeps existing migrations
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
3. Load reference data: run `supabase/seed.sql` in the SQL editor (or `npx supabase db reset` locally).
4. **Phone sign-in:** Dashboard → Authentication → Providers → enable **Phone**.
5. **SMS via a Pakistani gateway:** deploy the hook and point Auth at it:
   ```bash
   npx supabase functions deploy send-sms --no-verify-jwt
   npx supabase secrets set SEND_SMS_HOOK_SECRET=v1,whsec_... SMS_API_URL=... SMS_API_KEY=... SMS_SENDER=GWHEELS
   ```
   Then Authentication → Hooks → **Send SMS** → the `send-sms` function. Adjust `buildGatewayRequest()` in `supabase/functions/send-sms/index.ts` to the chosen provider's API.
6. Make yourself admin (SQL editor): `update profiles set role = 'admin' where phone = '+923XXXXXXXXX';`

## How it is organised

```
app/[locale]/          every page lives under /en or /ur (root layout sets lang + dir)
  dictionaries.ts      server-side translations via next/root-params
dictionaries/          en.json, ur.json
components/            UI components
lib/                   i18n, phone normalisation, Supabase clients
proxy.ts               locale redirect + Supabase session refresh
supabase/migrations/   schema, RLS, triggers
supabase/seed.sql      towns/districts, makes/models, paperwork statuses
supabase/functions/    send-sms auth hook (Deno)
supabase/tests/        PGlite database tests
```

## Data rules that live in the database

- **Paperwork rules are data.** `paperwork_statuses.allowed_district_ids` decides where an ad with that status may be posted; `drive_note_en/ur` is the "where it can be driven" text. The seeded values are **placeholders until the lawyer and GB Excise confirm the 2026 rules**: change the table, not the code.
- **Moderation:** new ads are `pending` unless the seller is a verified dealer. Owners can only mark their ads sold or deleted; editing a live ad sends it back to review. Admin status changes, bans and dealer verification are written to `admin_log` automatically.
- **Chassis numbers** are normalised (upper-case, no spaces/dashes), must be unique among active ads, and are refused if listed in `flagged_chassis`. The public only sees the last 4 characters.
- **Public reads** go through the `listings_public` view (live and sold ads of non-banned sellers). The `listings` table itself is visible only to its owner and admins.
