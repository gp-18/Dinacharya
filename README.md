# Dinacharya

Your day on one calm screen: an all-in-one personal planner (goals, to-dos, habits, money, notes, journal, interview prep, focus) for the laptop and the phone.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Design reference: [docs/design/](docs/design/README.md)
- Setup, local dev and deploy: [docs/SETUP.md](docs/SETUP.md)
- Build plan, one prompt per phase: [docs/PHASES.md](docs/PHASES.md)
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
- The API never sees passwords: Supabase Auth issues a JWT, the web app sends it as `Authorization: Bearer ...`, and the API verifies it against Supabase's JWKS on every request.

### Reminders, push and Telegram (optional)
Everything else works without these; each channel switches on when its keys are set in `apps/api/.env`.
- **Web push:** `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:`). Turn it on in Settings → Notifications on each device. On iPhone, add the app to the Home Screen first.
- **Telegram:** make a bot with @BotFather and set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and a random `TELEGRAM_WEBHOOK_SECRET`. Point Telegram at the API once:
  `curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<API_URL>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"`
  Then Settings → Telegram → Link Telegram.
- **The 5-minute cron:** set `CRON_SECRET`, then run `supabase/cron.sql` in the Supabase SQL editor (fill in the API URL and the same secret). Locally, trigger a run by hand:
  `curl -X POST -H "Authorization: Bearer <CRON_SECRET>" http://localhost:8000/api/cron/reminders`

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

## Status
- **Phase 1 (foundations): done.** Design tokens (light + dark), fonts, navy side menu and phone tab bar, no-flash theme switch, motion base, placeholder pages, magic-link sign-in with a route-guarding proxy, typed API client; FastAPI with JWKS auth, pooler-safe DB engine, optional Redis rate limit, `/api/health`, `GET`/`PUT /api/me`, profiles migration with RLS; Settings page.
- **Phase 2 (goals and to-dos): done.** Goals at month / week / day with parents, steps, logs and progress (steps and to-dos, a number, or manual); a monthly target splits into weeks and days; today's goal to-dos are made on the first open of the day from day targets, steps and day goals, and ticking one logs progress; own to-dos; the Today goals card and to-do list; the Plans goal tree with a goal editor; quick add (N, or the phone's +) with a live preview; Ctrl/Cmd+K to jump, run actions and search; a simple Inbox with a side-menu count.
- **Phase 3 (Today): done.** Paper-art hero whose sky, sun or moon and colours follow the real sunrise and sunset (computed from the profile's city coordinates), day dial, drifting clouds, birds, sparkle trail and a house that hops; shloka of the day from all 700 verses (curated practical ones first, English / Hindi, earlier days, Mark as read, streak); thought of the day from 106 original lines with the last 5 days; Plan-my-day and countdown strips; tiles; "Your day" timeline with drag to move and resize; Needs attention; Habits and Mood placeholders.
- **Phase 4 (breakdown, Plans, Calendar): done.** Plans: "the climb" (monthly goals as flags up a paper mountain), the month → week → today tree with "Carry unfinished goals to <next month>", the goal breakdown (month bar with the plan-says-today marker, four week cards with status, day cells hit / partly / missed / coming up with done / planned, tap any week or day to change its target, working-day toggles, Re-plan, cumulative planned-vs-actual chart) and trips as postcards with a packing list. Calendar: month, week and day views, filter chips, drag own to-dos and time blocks to another day, click an empty day to add, tap a day on the phone for its agenda, and the month / week / today goals panel.
- **Accounts:** sign up, sign in (password or email link), forgot / reset password, and a Profile page (name, city, email, password, sign out here or everywhere).
- **Phase 5 (Progress): done.** Day / week / month planned vs achieved: overall achievement %, focus time, to-dos, a planned-vs-achieved focus chart (by hour, day or week, % per bar, future periods planned only), By area (focus, to-dos, every number goal), and the period's goals with done / on track / behind / not yet. Pomodoro sessions are stored and feed the to-do, its goal (hour or minute goals) and focus time.
- **Phase 6 (reminders, push, PWA, cron, Telegram): done.** Events, birthdays, anniversaries and reminders with repeats (daily / weekly / monthly / yearly, every N, until a date or N times) and reminder times, on the calendar (one-off events drag to move), in Today's Coming up (with trips) and Needs attention (birthdays within a week with no gift). Reminders for timed to-dos (10 min before), events and a morning digest go out once each by web push and Telegram from `POST /api/cron/reminders`, which Supabase pg_cron calls every 5 minutes (`supabase/cron.sql`). The app installs as a PWA (manifest, code-drawn icons, `sw.js`). Settings turns notifications on per device and links Telegram; the bot takes /today, /done N, /help and any sentence as quick add.
- **Phase 7 (Money): done.** Accounts with balances (opening + income − expenses ± transfers); expense, income and transfer entries in three taps, with your own categories (sub-categories, monthly limits, reorder, archive, add inline); the month band (income, expenses vs budget, saved %, safe to spend per day); bills that repeat, remind, show on the calendar and in Needs attention, and record the expense when paid (or by autopay); savings jars (linked to a trip or a ₹ goal); split a bill and settle up; CSV/XLSX statement import with column mapping, duplicate detection and merchant rules; receipt photos; filters and CSV export; reports (daily spend, 6 months, merchants, categories). Quick add saves "Spent 340 on lunch upi" and "Pay internet on 5th every month 999"; Telegram takes /spent; Progress shows Spending against the budget.
- **Phase 8 (Notes): done.** Nested pages in a sidebar tree (drag to reorder or nest, or "Move to"), favourites, trash with restore; a TipTap editor with headings, lists, checklists, toggles, quotes, callouts, code, tables, images, dividers, a "/" menu and Markdown shortcuts; @-links to pages, to-dos, goals and people with a "Linked from" panel; tags; templates (meeting, study, trip, reading); autosave with the last 20 versions; Markdown export; Postgres full-text search in the sidebar and in Ctrl/Cmd+K (which now also finds money entries and people); Notion "Markdown & CSV" zip import keeping nesting, headings, lists, checklists, tables and images.
- **Phase 9 (Habits, Journal, Health): done.** Habits board with daily / weekday / N-a-week habits, count habits, streaks in days or weeks, 2 streak freezes a month, "Don't miss twice", a 12-week heatmap, reorder, archive and CSV import; auto-habits ticked by the shloka, the journal and workouts. Journal with a daily mood and three prompts, a mood line, weekly mood, year in pixels and searchable past entries. Health with water, steps, sleep (7 nights), today's workout, a self-care checklist and a weekly meal plan with a copyable grocery list. Today gets the Pomodoro, Habits and Mood cards and live Water, Steps and Focus tiles. Reminders for habits, bedtime, water and the nightly journal.
- **Phase 10 (Interview prep, Family, Library): done.** Interview prep with DSA / system design / core CS / LLD / Python OOP tracks, DSA CSV import, starter topics, spaced revision (1, 3, 7, 21 days; Struggled resets), today's prep, prep streak, readiness on Today's countdown, mock interviews and a Notes page per topic. Family with household avatars, rotating chores, birthdays and anniversaries, shared lists that take the meal plan's groceries, keep-in-touch rhythms and plants (in Needs attention and on the calendar). Library with the current book, Log pages (ticks the Read habit), finish estimate, up-next shelf, learning log and a 12-week learning heatmap. Today's Reading tile is live.
- **Phase 11 (productivity system): done.** Inbox sorting (Today, a chosen day, a note, an expense, delete) with Inbox zero; Plan my day (star the top three from goal to-dos, own to-dos and the Inbox, a capacity check with an over-capacity warning, then the kept items placed into free time, hard work in your best hours) linked and suggested from Today; full-screen Focus mode with the shared Pomodoro, a breathing ring, the task's goal chain and logged time, a steps checklist, rain / café / lo-fi sounds and distraction notes that land in the Inbox; "Don't miss twice" smaller versions of missed goal to-dos; Estimate vs actual and Best focus hours on Progress (estimates scale for areas you under- or overestimate); interview readiness weighted per the spec; Sunday weekly planning (review, targets from what's left of each monthly goal, days off, lock in with confetti); Close the day (move unfinished to-dos, Inbox, journal, tomorrow's first block) from the side menu card.
- **Phase 12 (motion and polish): done.** The SPEC 5 motion set (ritual steps slide, to-do ticks burst with a word, twinkling focus stars, a floating Inbox-zero plane, confetti on locking in the week, all off under reduced motion), skeletons and empty states, an offline view of Today from the service worker with an offline banner, JSON export and import of everything in Settings, security headers on web and API, docs hidden in production, and Lighthouse accessibility and best practices of 96–100 on the main pages.
- All 12 phases are built. See docs/DECISIONS.md for the choices made along the way.
