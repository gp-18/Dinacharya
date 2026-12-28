# Setup: accounts, local dev and free hosting

All services here are on free plans.

## 1. Accounts (once)
- GitHub (repo: gp-18/Dinacharya)
- Vercel (sign in with GitHub)
- Supabase (sign in with GitHub)
- Upstash (for Redis)
- Telegram: message @BotFather, send `/newbot`, keep the token (needed from Phase 6)

## 2. Tools on your laptop
- Node.js 22 (20.9+ works locally, but Supabase is dropping Node 20; CI and Vercel use 22), Git
- Python 3.12 or newer and `uv` (`curl -LsSf https://astral.sh/uv/install.sh | sh`, or `pip install uv`; on Windows `python -m pip install --user uv` and run it as `python -m uv ...` if `uv` isn't on PATH)
- Vercel CLI (`npm i -g vercel`) and Supabase CLI (`npx supabase ...` works without installing)
- Claude Code

## 3. Supabase
1. New project → region **Mumbai** → save the database password.
2. Project Settings → API keys: copy the **project URL**, **publishable key**, **secret key**.
3. Project Settings → Database → Connection string → **Transaction pooler** (port 6543). Use it as `DATABASE_URL`, changing the scheme to `postgresql+asyncpg://`.
4. JWKS URL: `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`.
5. Authentication → URL configuration: Site URL = your web Vercel URL; add `http://localhost:3000/**` and `https://<your-web>.vercel.app/**` as redirect URLs. The magic link lands on `/auth/callback`, which those patterns cover.
6. Authentication → Sign In / Providers: keep **Email** on. To stop strangers signing up, turn off "Allow new users to sign up" after your first sign-in.
7. The API verifies tokens with the project's asymmetric JWT signing keys (JWKS). New projects use them by default; on an older project, migrate to JWT signing keys under Project Settings → JWT Keys.

## 4. Upstash
Create a Redis database in the region closest to Mumbai and copy the `rediss://` URL into `UPSTASH_REDIS_URL`.

## 5. Local development
```
# API
cd apps/api
cp .env.example .env        # fill in values
uv sync
uv run alembic upgrade head   # creates profiles, goals, to-dos and inbox tables with RLS
uv run uvicorn app.main:app --reload --port 8000
# http://localhost:8000/api/health  ->  {"status":"ok"}
# http://localhost:8000/api/docs    ->  interactive API docs

# Web (new terminal)
cd apps/web
cp .env.example .env.local  # API_ORIGIN=http://localhost:8000
npm install
npm run dev                 # http://localhost:3000 -> /login
```
Sign in with your email, open the link on the same device, and you land on `/today`. Settings (`/settings`, or More → Settings on the phone) loads and saves your profile through the API. Set your timezone there first: "today" (and so today's goal to-dos) follows it.

Tests: `cd apps/api && uv run pytest` starts its own throwaway Postgres (pgserver), so it needs no Supabase project or `.env`. To use an existing server instead, set `TEST_DATABASE_URL` (it creates and drops a `dinacharya_test` database there).

Migrations run from your laptop (or CI) against Supabase, never from Vercel: `cd apps/api && uv run alembic upgrade head` after pulling a change that adds one.

## 6. Deploy on Vercel (two projects, same repo)
1. **api:** Add New → Project → import gp-18/Dinacharya → Root Directory `apps/api` → Framework Preset: FastAPI (auto-detected from `app/main.py` + `pyproject.toml`) → add the api env vars from `apps/api/.env.example` (`ENVIRONMENT=production`, which hides `/api/docs`; `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWKS_URL`, `UPSTASH_REDIS_URL`; `ALLOWED_ORIGINS` can stay empty) → Deploy. Check `https://<api>.vercel.app/api/health` returns `{"status":"ok"}`.
2. **web:** Add New → Project → same repo → Root Directory `apps/web` → Node.js 22 → env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `API_ORIGIN` = the api URL (no trailing slash) → Deploy. Check `https://<web>.vercel.app/api/health` also returns ok: that proves the rewrite.
3. Add the web URL to Supabase's Site URL and redirect URLs (section 3), then sign in on the deployed site.
4. Every push to `main` redeploys both. Pull requests get preview URLs.

## 7. Reminders every 5 minutes (from Phase 6)
Run [supabase/cron.sql](../supabase/cron.sql) once in the Supabase SQL editor, after replacing `<API_URL>` (the api project's URL) and `<CRON_SECRET>` (the same value as the API's `CRON_SECRET`). It enables `pg_cron` and `pg_net`, keeps the secret in Vault, calls `POST /api/cron/reminders` every 5 minutes and cleans the de-dupe tables nightly. To stop it: `select cron.unschedule('dinacharya-reminders'); select cron.unschedule('dinacharya-cleanup');`

## 8. Telegram bot (from Phase 6)
```
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-api>.vercel.app/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```
Then in the app: Settings → Link Telegram, and send the code to your bot.

## 9. Google Calendar, both ways
Free. Use the Google account whose calendar you want (a work account's admin may block it). In [Google Cloud Console](https://console.cloud.google.com):
1. **Project:** top bar → New project → name it `Dinacharya` → Create, then select it.
2. **API:** APIs & Services → Library → search "Google Calendar API" → **Enable**.
3. **Sign-in screen:** Google Auth Platform → Get started → app name `Dinacharya`, your email. For the audience pick **Personal** if it's offered; otherwise **External**, and afterwards Audience → **Publish app**, so it says "In production". Left in "Testing", Google signs the app out every 7 days.
4. **Client:** Google Auth Platform → Clients → Create client → **Web application** → under *Authorised redirect URIs* add `https://<your-web>.vercel.app/settings/google` (and `http://localhost:3000/settings/google` for local dev) → Create. Copy the client ID and the client secret.
5. **Vercel:** the **api** project → Settings → Environment Variables → `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` → Save, then Deployments → ⋯ → Redeploy.
6. **Connect:** Dinacharya → Settings → Google Calendar → Connect. If Google says it hasn't verified the app: Advanced → Go to Dinacharya (it's your own app). Leave the calendar box ticked.

It then syncs by itself: at once when you change something here, and every 5 minutes with the reminder job (section 7) for changes in Google. Changing the client secret later means connecting again.

## 10. Install on your devices
- **Laptop (Chrome/Edge):** open the web URL → install icon in the address bar → pin it.
- **Android (Chrome):** menu → Install app → allow notifications in Settings.
- **iPhone (Safari):** Share → Add to Home Screen → open it from the home screen → enable notifications in Settings (iOS 16.4+).

## Free-plan limits to remember
- Supabase Free pauses after about a week of low activity; the 5-minute cron and daily use keep it awake. It has no automatic backups; the app saves its own every Sunday when `SUPABASE_SECRET_KEY` is set (Settings → Your data). Download one now and then, since they live in the same project.
- Vercel Hobby is for personal, non-commercial use. Its own cron runs only once a day, which is why reminders use Supabase; it only runs the daily check that reminders are still going out.
- Upstash Free: 256 MB and 500K commands a month, plenty for one person.
