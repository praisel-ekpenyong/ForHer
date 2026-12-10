# ForHer

An installable PWA for adult women in Nigeria that connects cycle tracking to practical care. Read `GLOSSARY.md`, `docs/spec-v1.md` and `docs/adr/` before changing behaviour, and `CONTRIBUTING.md` before changing anything.

## Run it

Needs Node 24 and pnpm (the version in `package.json`; `corepack pnpm` runs exactly that version). That is enough to develop, typecheck, lint, run the Vitest tests and build:

```sh
pnpm install
pnpm dev
```

Docker is not needed for this. The database tests and the full Playwright suite need local Supabase, which runs in Docker, so they run in CI. If you do have Docker (or Podman with `DOCKER_HOST` pointing at its socket), you can run them locally too:

```sh
pnpm db:start   # local Supabase on http://127.0.0.1:54321, migrations applied
pnpm db:test    # pgTAP tests in supabase/tests/
pnpm test:e2e
```

`pnpm db:stop` stops Supabase. `pnpm db:reset` rebuilds the local database from `supabase/migrations/`.

## Check it

| Command | What it runs |
| --- | --- |
| `pnpm typecheck` | TypeScript, strict |
| `pnpm lint` | ESLint, including the rule that only Dispatch opens outbound links |
| `pnpm test` | Vitest, for pure modules |
| `pnpm db:test` | pgTAP tests of the database (`supabase/tests/`), local Supabase |
| `pnpm test:e2e` | Playwright on the built PWA, Android Chrome viewport, local Supabase |
| `pnpm build && pnpm check:trackers` | Fails if an analytics, ads or attribution SDK is in the production dependencies or the build (ADR-0005) |

CI runs all of them on every PR, and `.github/workflows/deploy.yml` deploys a Cloudflare Pages preview.

## Preview deploys

Every PR gets an HTTPS preview on Cloudflare Pages. To set this up for the first time (Cloudflare token, GitHub secrets, the Pages project, and an install test on an Android phone), run the wizard:

```sh
scripts/setup-cloudflare-preview.sh
```

## Production backend

Production (`main`, on forherapp.pages.dev) uses a hosted Supabase project in London (ADR-0006). To set it up the first time, run the wizard. It creates the project, applies the migrations, sends sign-in codes through a dedicated Gmail account, sets the `SUPABASE_URL` and `SUPABASE_ANON_KEY` repo variables, and redeploys `main`:

```sh
scripts/setup-supabase-production.sh
```

Deploying doesn't change the hosted project. When a PR adds a migration, apply it to production **before** merging the code that needs it, from the PR's branch in a checkout linked by the wizard: `pnpm exec supabase db push --remote --dry-run`, then `pnpm exec supabase db push --remote`. Without `--remote` it targets the local stack.

### Google sign-in

1. Create ForHer's Google OAuth client, turn the Google provider on, and allow `<site>/auth/google` as a redirect URL.
2. Then set the GitHub Actions variable `GOOGLE_SIGN_IN` to `true` and redeploy. Until then the app doesn't offer Google.
3. Check with real accounts: an email-code account signed in with Google at the same address is the same account, and returning from Google works in the installed app.

## Test seams

- **The app as she uses it**: Playwright drives the e2e build (`vite build --mode e2e`). Use the `seams` fixture in `e2e/fixtures.ts`.
- **What main deploys**: tests in `e2e/production/` drive a plain production build (`dist-production-e2e/`), with no seams and no placeholder health content. Use them for what production must or mustn't contain.
- **Dispatch and the clock**: `src/dispatch/dispatch.ts` is the only code that opens `sms:`, `tel:`, `wa.me` and map links; read time from `useClock()`, never `new Date()`. In the e2e build, `seams.openedLinks()` returns what Dispatch opened instead of leaving the app, and `seams.startAt(date)` sets the clock.
- **Google sign-in**: the local stack has no Google. `e2e/support/google.ts` answers the app's trip to Google in the browser (`googleSignsIn`, `googleIsCancelled`) with a real local account's session, so everything after Google is real.
- **ForHer Plus flags**: the e2e build has Plus unlocked, as in the pilot (`src/plus/features.ts`). `seams.lockPlus()` turns it off, so free-tier limits such as three Circle Members apply.
- **Pure modules**: Vitest, next to the module (`*.test.ts`).
- **Period Prep push** (issue #16): the e2e build fakes the browser push registrar (permission granted, fixed subscription) while the subscription row is stored for real against local Supabase. The daily job's decisions are pure (`src/cycle/periodPrep.ts`, shared verbatim with the Edge Function in `supabase/functions/period-prep/`) and tested with a controllable "now" and a push recorder.
