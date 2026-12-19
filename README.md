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

## Quick start
```
cd apps/api && cp .env.example .env && uv sync && uv run alembic upgrade head && uv run uvicorn app.main:app --reload --port 8000
cd apps/web && cp .env.example .env.local && npm install && npm run dev   # http://localhost:3000
```
Full steps, including Supabase and Vercel: [docs/SETUP.md](docs/SETUP.md).

## Checks
```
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
- Phase 5 (Progress) next.
