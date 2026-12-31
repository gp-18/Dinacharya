# Dinacharya

Your day on one calm screen: an all-in-one personal planner (goals, to-dos, habits, money, a 52-week savings challenge (a lakh in a year), notes, journal, interview prep, focus) for the laptop and the phone.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Design reference: [docs/design/](docs/design/README.md)
- Setup, local dev and deploy: [docs/SETUP.md](docs/SETUP.md)
- Decisions: [docs/DECISIONS.md](docs/DECISIONS.md)
- Rules for Claude Code: [CLAUDE.md](CLAUDE.md)

## Stack
Next.js 16 + Tailwind v4 (apps/web) · FastAPI + SQLAlchemy async (apps/api) · Supabase (Postgres, Auth, Storage, pg_cron) · Upstash Redis · Vercel (free plans) · Telegram bot.

## Layout
```
apps/web   Next.js app: src/app (routes), src/components (shell, ui, goals, todos, dialogs), src/lib (nav, format, api hooks, supabase)
apps/api   FastAPI app: app/core (config, db, auth, redis, rate limit), app/<area> (models, schemas, service, router)
           migrations/ (Alembic), tests/, openapi.json (the contract the web types are built from)
docs/      spec, design, decisions, setup
```

## Going live: what's left to do
The code is finished and on GitHub (`gp-18/Dinacharya`, branch `main`). Four setups remain, all done in web dashboards plus two commands on your laptop. Allow about an hour. Do them in this order, and tick each box as you go.

### Step 1. Supabase (database and sign-in)
- [ ] Go to [supabase.com](https://supabase.com) → **New project** → region **Mumbai (ap-south-1)** → set a database password and save it somewhere safe.
- [ ] Open **Project Settings → API keys** and copy three values: the **Project URL**, the **publishable key** (`sb_publishable_...`) and the **secret key** (`sb_secret_...`, keep it private).
- [ ] Open **Project Settings → Database → Connection string → Transaction pooler** (port **6543**) and copy it. Change the start from `postgresql://` to `postgresql+asyncpg://` and put in your password. This is your `DATABASE_URL`.
- [ ] Your JWKS URL is `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` (`<project-ref>` is the id in your Project URL).
- [ ] Create the tables from your laptop:
  ```
  cd apps/api
  cp .env.example .env          # put DATABASE_URL, SUPABASE_URL and SUPABASE_JWKS_URL in it
  uv sync
  uv run alembic upgrade head   # creates every table, with row-level security
  ```
- [ ] In the Supabase **SQL editor**, paste and run all of [supabase/storage.sql](supabase/storage.sql). It creates the private buckets for receipt photos and note images.
- [ ] Optional: go to [upstash.com](https://upstash.com) → create a free Redis database near Mumbai → copy the `rediss://` URL (`UPSTASH_REDIS_URL`). It turns on rate limiting; the app works without it.

### Step 2. Vercel project "api" (the backend)
- [ ] Make a random secret for the cron job and keep it: `python -c "import secrets; print(secrets.token_urlsafe(32))"`. This is your `CRON_SECRET`.
- [ ] Go to [vercel.com](https://vercel.com) → **Add New → Project** → import `gp-18/Dinacharya` → **Root Directory: `apps/api`** (Vercel detects FastAPI).
- [ ] Add these Environment Variables:

  | Name | Value |
  |---|---|
  | `ENVIRONMENT` | `production` |
  | `DATABASE_URL` | from Step 1 (pooler, port 6543, `postgresql+asyncpg://`) |
  | `SUPABASE_URL` | the Project URL |
  | `SUPABASE_JWKS_URL` | the JWKS URL |
  | `SUPABASE_SECRET_KEY` | the secret key (weekly backups, images in Notion imports) |
  | `CRON_SECRET` | the secret you just made |
  | `UPSTASH_REDIS_URL` | optional, from Step 1 |

- [ ] Click **Deploy**. Then open `https://<your-api>.vercel.app/api/health`. It should show `{"status":"ok"}`.

### Step 3. Vercel project "web" (the app)
- [ ] **Add New → Project** → the same repo → **Root Directory: `apps/web`** → Node.js **22**.
- [ ] Add these Environment Variables:

  | Name | Value |
  |---|---|
  | `NEXT_PUBLIC_SUPABASE_URL` | the Project URL |
  | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key |
  | `API_ORIGIN` | `https://<your-api>.vercel.app` (no slash at the end) |

- [ ] Click **Deploy**. Then open `https://<your-web>.vercel.app/api/health`. Seeing `{"status":"ok"}` here proves the web app reaches the API.
- [ ] Back in Supabase → **Authentication → URL Configuration**: set **Site URL** to `https://<your-web>.vercel.app`. Add these **Redirect URLs**: `https://<your-web>.vercel.app/**` and `http://localhost:3000/**`.

### Step 4. Reminders, push, Telegram and a final check
- [ ] **Reminders every 5 minutes:** open [supabase/cron.sql](supabase/cron.sql). Replace `<API_URL>` with `https://<your-api>.vercel.app` and `<CRON_SECRET>` with your secret, then run it in the Supabase SQL editor. This also keeps the free Supabase project from pausing, and schedules the IPO list update (9:41 am and 6:11 pm IST). If you ran it before Investments existed, run just its `dinacharya-ipos` block.
- [ ] **Web push (optional):** run `npx web-push generate-vapid-keys`. In the **api** project add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:` plus your email), then **Redeploy**.
- [ ] **Telegram (optional):** in Telegram, message @BotFather → `/newbot`, and copy the token and the bot's username. In the **api** project add `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and a random `TELEGRAM_WEBHOOK_SECRET`, then **Redeploy**. Then run once:
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-api>.vercel.app/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"`
- [ ] **Final check on the live site:**
  1. Sign up at `/signup`. Then in Supabase → **Authentication → Sign In / Providers**, turn off "Allow new users to sign up" so nobody else can.
  2. In **Settings**, set your city and timezone (they decide what "today" is).
  3. Add a goal and a to-do, try quick add (**N**), and open **Plan my day**.
  4. Turn on **Notifications on this device**, and link **Telegram** if you set it up.
  5. Install the app: on your laptop, use the install icon in the address bar. On Android, Chrome menu → Install app. On iPhone, Safari → Share → Add to Home Screen.
  6. Settings → **Export everything (JSON)** gives you a backup. With `SUPABASE_SECRET_KEY` set, the app also saves one to Supabase Storage every Sunday (last 8 kept, listed on the same card). Those live in the same project as your data, so download one now and then.

**After future code changes:** pushing to `main` redeploys both projects by itself. When a change adds a migration, also run `cd apps/api && uv run alembic upgrade head` from your laptop.

More detail and troubleshooting: [docs/SETUP.md](docs/SETUP.md).

## Running it locally

You run two programs side by side: the **API** (FastAPI, port 8000) and the **web app** (Next.js, port 3000). The web app forwards every `/api/...` call to the API, so you only ever open http://localhost:3000.

### What you need
| Tool | Version | Check |
|---|---|---|
| Node.js | 20.9+ (22 recommended) | `node -v` |
| Python | 3.12+ | `python --version` |
| uv (Python package manager) | any recent | `uv --version` (install: `pip install uv`) |
| A Supabase project | free plan is fine | https://supabase.com |

Redis is optional locally (rate limiting and caching switch off without it).

### 1. Supabase (once)
1. Create a project. Under **Project Settings → API keys** copy the project URL and the **publishable** key; under **Project Settings → Database → Connection string → Transaction pooler** copy the URI (port 6543).
2. **Authentication → Sign In / Providers → Email**: keep *Email* enabled. "Confirm email" on means new accounts must click the link before signing in (recommended).
3. **Authentication → URL Configuration**: set *Site URL* to `http://localhost:3000` and add `http://localhost:3000/auth/callback` to *Redirect URLs* (add your Vercel URL too when you deploy).

### 2. Backend (apps/api)
```bash
cd apps/api
cp .env.example .env          # then fill in DATABASE_URL, SUPABASE_URL, SUPABASE_JWKS_URL
uv sync                       # installs Python dependencies into .venv
uv run alembic upgrade head   # creates the tables (with row-level security)
uv run uvicorn app.main:app --reload --port 8000
```
- `DATABASE_URL` is the pooler URI with the scheme changed to `postgresql+asyncpg://`.
- Check it's up: http://localhost:8000/api/health → `{"status":"ok"}`. Interactive API docs: http://localhost:8000/docs.
- After pulling new code, run `uv run alembic upgrade head` again to apply new migrations.

### 3. Frontend (apps/web)
In a second terminal:
```bash
cd apps/web
cp .env.example .env.local    # fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev                   # http://localhost:3000
```
Open http://localhost:3000, choose **Create an account**, confirm the email, and you land on Today. Your profile (name, email, password, sign out) is under your name at the bottom of the side menu, or *More → Profile* on the phone; everything else is in Settings.

Production build of the web app: `npm run build && npm run start`.

### Accounts and sign-in
- Sign up with name, email and password (`/signup`); sign in with password or an emailed link (`/login`).
- Forgot password: `/forgot-password` emails a link that opens `/reset-password`.
- Branded emails: the HTML for the sign-up, sign-in link, password reset and email change emails is in [supabase/templates/](supabase/templates/). Paste each into Supabase → **Authentication → Emails → Templates** (see the README there). Supabase only lets you edit them, and only delivers to people outside your Supabase team, once **custom SMTP** is set up.
- The API never sees passwords: Supabase Auth issues a JWT, the web app sends it as `Authorization: Bearer ...`, and the API verifies it against Supabase's JWKS on every request.

### Reminders, push and Telegram (optional)
Everything else works without these; each channel switches on when its keys are set in `apps/api/.env`.
- **Web push:** `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:`). Turn it on in Settings → Notifications on each device. On iPhone, add the app to the Home Screen first.
- **Telegram:** make a bot with @BotFather and set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and a random `TELEGRAM_WEBHOOK_SECRET`. Point Telegram at the API once:
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<API_URL>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"`
  Then Settings → Telegram → Link Telegram.
  Reminders on Telegram carry **✓ Done**, **Snooze 10 min** and (to-dos) **Tomorrow →** buttons, water has **+1 glass**, and you can reply to the 9:30 pm journal reminder to write it (add "mood 4" for the mood, or send `/journal` any time). Also, and every Sunday at 9 pm the bot sends your data as a JSON file (Settings → What to send → Weekly backup; restore it with Settings → Data → Import).
- **Google Calendar:** events, birthdays, anniversaries and reminders stay the same here and in your main Google calendar. Make a free Google Cloud client ([docs/SETUP.md](docs/SETUP.md) section 9), set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the API, then Settings → Google Calendar → Connect.
- **Is the cron alive?** Settings → Notifications shows when reminders last ran, and a banner appears when they stop. Vercel also calls `/api/cron/watch` once a day (`apps/api/vercel.json`) and sends you a push if the 5-minute job died.
- **The 5-minute cron:** set `CRON_SECRET`, then run `supabase/cron.sql` in the Supabase SQL editor (fill in the API URL and the same secret). Locally, trigger a run by hand:
  `curl -X POST -H "Authorization: Bearer <CRON_SECRET>" http://localhost:8000/api/cron/reminders`
- **Habits on certain days:** Habits → New habit → Chosen days, tap the days (Sa for Saturday) and pick the start day. It is listed under Today, and reminds you, only on those days; the rest of the week it waits under Other days.
- **Routines:** Habits → New routine: pick the habits, their order and one reminder time. The reminder opens the checklist (`/routine`), and the habits inside stop reminding one by one.
- **Voice quick add:** press N (or +), tap the mic and speak ("Call Rahul at 7 pm"). It needs the microphone permission and internet. Chrome sends the audio to Google's speech service and Safari to Apple's; Dinacharya only gets the text.
- **Balances carry over:** each account shows what it brought forward from last month and, for a past month, its closing balance. Set the opening amount once; nothing to do on the 1st.
- **Money alerts:** give a category a monthly limit (Money → Categories) and you get a message at 80% and at 100%. Money → Bills also points out payments that look like subscriptions, with **Add as bill**.
- **Reminder timing:** timed to-dos and habits ping 10 minutes before their time; events use their own reminder offset. On Android and desktop a push has **Snooze 10 min**, and to-do and habit pushes also have **✓ Done**, which ticks the item without opening the app (both need `CRON_SECRET`, which signs them). The bedtime reminder lists what's still open and opens Close the day. Planning nudges (focus block, Plan your day, 1 pm top three, streak at risk, Sunday planning) only go out when there's something to do; Settings → What to send turns kinds off, and quiet hours and hold-during-focus delay the rest. The morning brief comes at your wake-up time (Settings → Daily targets); the month in money at 8 pm on the month's last day.
- **Focus timer pushes:** run the `dinacharya-focus-alarms` and `dinacharya-cron-history` blocks of `supabase/cron.sql` once; then the phone gets "Focus done" / "Break over" within about 15 seconds of the end, even locked.
- **Phone shortcuts:** long-press the installed app's icon for Quick add, Start focus, Add expense and Tonight's journal (drag one to the home screen to keep it there). After a manifest change, Android refreshes them within about a day, or at once if you remove and re-add the app.
- **Manifestation (3-6-9):** the Manifestation page holds anything you want to manifest (**Reorder** puts them in your own order) and today's 3-6-9 (one line, written 3 / 6 / 9 times morning, afternoon, evening). Its reminders follow Settings → What to send.
- **Today on this device:** Settings → Today on this device hides cards and moves them up or down; each phone or laptop keeps its own layout. The Now card at the top shows the current block, the next one and your top three.
- **Phone gestures:** swipe a to-do right to tick it or left to move it to tomorrow; in the installed app, pull down at the top to refresh.
- **Year in review:** Progress → Year in review (or search "Year"); a push comes at 8:30 pm on 31 December.
- **Share to Dinacharya:** once installed, the app is in Android's share menu. Share a UPI, bank or card message to get a filled-in expense, or anything else (a link, a chat) to save it to the Inbox. Like shortcuts, it appears after Android refreshes the app.
- **Offline:** quick add, new expenses, habit ticks and Inbox captures work offline and are sent when the connection is back (the banner says how many are waiting).
- **Location:** Settings → Location → Use my location (per device) lets weather, sunrise and reminder times follow the phone. City names come from a bundled GeoNames file (CC BY 4.0); rebuild it with `uv run python scripts/build_cities.py cities15000.txt` (see the script's header).
- **The IPO list (Investments):** `cron.sql` also updates it twice a day. Locally, fill it by hand (it reads the public GMP sites, so it needs internet):
  `curl -X POST -H "Authorization: Bearer <CRON_SECRET>" http://localhost:8000/api/cron/ipos`
  The answer lists any site that didn't respond; with none responding, the old list is kept.

### Receipt photos and note images (optional)
Run `supabase/storage.sql` once in the Supabase SQL editor. It makes private `receipts` and `note-images` buckets where each user can only reach their own folder. Images in a Notion import are uploaded by the API, so set `SUPABASE_SECRET_KEY` in `apps/api/.env` (Supabase → Project Settings → API keys → secret key); without it the import still runs and just skips images.

### Troubleshooting
| Symptom | Fix |
|---|---|
| Web shows "Missing NEXT_PUBLIC_SUPABASE_URL..." | `apps/web/.env.local` is missing or the dev server was started before you created it: restart `npm run dev`. |
| Every page says "Couldn't load..." | The API isn't running on port 8000, or `API_ORIGIN` in `.env.local` points elsewhere. |
| API returns 401 | `SUPABASE_JWKS_URL` doesn't belong to the same project as the web app's Supabase URL. |
| Email link says "expired or already used" | Open the newest email, on the same browser; check the redirect URL in Supabase (step 1.3). |
| Windows: every web test fails with "reading 'config'" | Run from a path with an upper-case drive (`C:\...`), not `c:\...`. |

Deploying to Vercel and Supabase cron: [docs/SETUP.md](docs/SETUP.md).

## Checks
```bash
cd apps/web && npm run lint && npm run typecheck && npm run test && npm run build
cd apps/api && uv run ruff check . && uv run mypy app && uv run pytest
```
API tests run against real Postgres: a throwaway local server via `pgserver` (dev dependency, nothing to install), or `TEST_DATABASE_URL` if set (CI uses a Postgres 16 service).
After changing an API schema: `cd apps/api && uv run python -m scripts.export_openapi`, then `cd apps/web && npm run gen:api`. CI fails if either is stale.
