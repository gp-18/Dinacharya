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
apps/web   Next.js app: src/app (routes), src/components, src/lib (nav, theme, api client, supabase)
apps/api   FastAPI app: app/core (config, db, auth, redis, rate limit), app/<area> (models, schemas, repository, router)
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
After changing an API schema: `cd apps/api && uv run python -m scripts.export_openapi`, then `cd apps/web && npm run gen:api`. CI fails if either is stale.

## Status
- **Phase 1 (foundations): done.** Design tokens (light + dark), fonts, navy side menu and phone tab bar, no-flash theme switch, motion base, placeholder pages, magic-link sign-in with a route-guarding proxy, typed API client; FastAPI with JWKS auth, pooler-safe DB engine, optional Redis rate limit, `/api/health`, `GET`/`PUT /api/me`, profiles migration with RLS; Settings page.
- Phase 2 (goals, to-dos, quick add, Ctrl/Cmd+K) next.
