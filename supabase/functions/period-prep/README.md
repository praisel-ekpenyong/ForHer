# Period Prep — daily Edge Function

Runs once a day: for every User with Period Prep on, it runs the shared
cycle rules (`src/cycle/rules.ts`, imported verbatim by
`src/cycle/periodPrep.ts`) over her synced Logs, and on her Period Prep
date sends a high-priority Web Push (VAPID) with discreet wording — "Your
Comfort Mode is ready" — that opens `/period-prep`. Nothing is sent for an
Irregular Cycle or when Period Prep is off. The decision logic is the pure
core in `src/cycle/periodPrep.ts`; this directory is only the Deno wrapper
(Supabase reads with the service role, secrets, the real push sender), so
the job is unit-tested with a controllable "now" and a push recorder in
`src/cycle/periodPrep.test.ts` without any of this running.

## Request

`POST` with JSON body `{"now": "<ISO time>"}` — `now` is a parameter so a
run can be rehearsed or replayed as of any moment; omit it (or send an
empty body) for the real now. The daily schedule sends
`{"now": "<server time>"}`.

The endpoint requires either:

- header `x-period-prep-secret: <PERIOD_PREP_CRON_SECRET>`, or
- `Authorization: Bearer <service-role key>`.

Responses are counts only (`{now, users, sent, failed}`); errors are
`unauthorized` (401), `invalid_now`/`invalid_body` (400),
`supabase_not_configured` / `push_not_configured` (503).

## Environment variables (names only — never commit values)

| Name | Where | What it is |
| --- | --- | --- |
| `SUPABASE_URL` | platform-provided | Project URL (also `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY`, platform-provided service-role key). |
| `PERIOD_PREP_CRON_SECRET` | function secret | Shared secret the daily pg_cron call presents. Generate a long random value; set the same value as the database setting below. |
| `VAPID_PUBLIC_KEY` | function secret | VAPID public key. The app build must ship the same key as `VITE_VAPID_PUBLIC_KEY`. |
| `VAPID_PRIVATE_KEY` | function secret | VAPID private key. Server only — never in the app build, never in git. Losing it means issuing a new keypair and every phone re-subscribing. |
| `VAPID_SUBJECT` | optional | Contact URI for VAPID (`mailto:` or `https:`). Defaults to the production site. |

Generate a keypair once (for example `web-push generate-vapid-keys`, or the
`web-push` library's `generateVAPIDKeys()`), then set the public key as a
build variable (`VITE_VAPID_PUBLIC_KEY`) and both Function secrets above.
Set secrets with `pnpm exec supabase secrets set NAME=... --project-ref <ref>`
(locally: `supabase/functions/.env` / `--env-file`, both gitignored — check
before committing; `.env.e2e`'s VAPID key is a fake for tests, not a pair).

## Daily schedule

The migration `20261213000000_period_prep.sql` installs a pg_cron job
(`period-prep-daily`, 06:00 UTC = 07:00 Nigeria) calling
`private.invoke_period_prep_job()`, which POSTs to this function through
pg_net — but only once its URL and secret are configured as database
settings on the hosted project, e.g.:

```sql
alter database postgres set app.period_prep_job_url = 'https://<ref>.supabase.co/functions/v1/period-prep';
alter database postgres set app.period_prep_cron_secret = '<same value as PERIOD_PREP_CRON_SECRET>';
```

Until both are set, the scheduled call logs a notice and does nothing, so
applying the migration alone sends nothing. Deploy with
`pnpm exec supabase functions deploy period-prep` after the migration is
applied (deploying is a deliberate, separate step — nothing here deploys
itself).
