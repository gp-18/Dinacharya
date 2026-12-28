# CLAUDE.md: Dinacharya

Read this file at the start of every session. It's the working agreement for this repo.

## What this is
Dinacharya is Parth's all-in-one personal planner (one user, laptop + phone PWA). The full product spec is `docs/SPEC.md`; read the relevant sections before changing a feature. The look is defined by `docs/design/` (screenshots + HTML mockups). Decisions go in `docs/DECISIONS.md`.

## How we work
- All 12 phases of `docs/SPEC.md` section 10 are built; work is now fixes and new features, one change at a time.
- Before a change, read the relevant SPEC sections and, for UI, the matching mockup screenshot(s) and HTML file(s) in `docs/design/`; for anything bigger than a small fix, write a short plan (files, migrations, endpoints, components) before coding.
- Finish each change by running the checks below, updating `README.md` and `docs/DECISIONS.md` when behaviour or setup changes, then summarising what changed and exactly how to test it (URLs, clicks, commands).
- Ask before adding a dependency or service that SPEC section 2 doesn't list.
- Small, focused commits with clear messages. Never commit secrets or `.env` files.
- If something in the spec is ambiguous, pick the simplest reasonable reading, note it in DECISIONS.md, and say so in the summary.

## Repo layout
```
apps/web   Next.js 16 frontend (Vercel project "web", root = apps/web)
apps/api   FastAPI backend   (Vercel project "api", root = apps/api; app object in app/main.py)
docs/      SPEC.md, DECISIONS.md, SETUP.md, design/
supabase/  SQL for pg_cron, RLS helpers and seeds that aren't Alembic migrations
```

## Frontend rules (apps/web)
- This is Next.js 16.x. It differs from older versions. Before writing framework code, read the relevant guide in `apps/web/node_modules/next/dist/docs/` (for example `app/getting-started/proxy.md`, `app/guides/authentication.md`, `app/guides/authentication-with-cache-components.md`, `app/getting-started/caching.md`). Heed deprecation notices printed by `next dev` / `next build`.
  - Middleware is now **Proxy**: use `src/proxy.ts` exporting `proxy()`, not `middleware.ts`.
  - `create-next-app` enables `cacheComponents`. Reading `cookies()`/`headers()` (e.g. the Supabase session) must happen inside a `<Suspense>` boundary or in `use cache: private` functions, or the build fails. Keep session reads in a small data-access layer.
  - Tailwind v4 is wired through the Turbopack loader in `next.config.ts`; theme tokens live in `src/app/globals.css` under `@theme`.
- Design tokens: every colour, radius and shadow is a CSS variable from SPEC section 5 (light + dark). No hard-coded hex in components.
- Form controls: use `Select`, `DateField`, `TimeField`, `Slider` and `confirm()` from `src/components/ui`; never a native `<select>`, date/time input or `window.confirm`.
- Fonts via `next/font/google`: Geist, Instrument Serif, Noto Serif Devanagari, Geist Mono.
- Data fetching: TanStack Query + a typed client generated from the API's OpenAPI (`npm run gen:api`). Browser calls go to `/api/...` (rewritten to the API project); attach the Supabase access token as `Authorization: Bearer`.
- Motion: follow SPEC section 5. CSS for hovers/entrances, framer-motion for step transitions and list changes. Everything off under `prefers-reduced-motion`.
- Accessibility: real `<button>`/`<a>`/`<label>`, 44px touch targets, 4.5:1 contrast, visible focus.
- Phone: bottom tab bar under 768px; test at 390px and 1440px.

## Backend rules (apps/api)
- Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 async + asyncpg, Alembic, uv.
- `DATABASE_URL` is the Supabase **pooler** (transaction mode, port 6543); create the engine with `connect_args={"statement_cache_size": 0}` and a small pool. Use `NullPool` or tiny pool sizes since it runs serverless.
- Auth: verify the Supabase JWT on every request against `SUPABASE_JWKS_URL` (PyJWT `PyJWKClient`, cache the keys); `sub` is the user id. Every query filters by `user_id`. RLS stays enabled in every migration.
- Redis is optional locally: if `UPSTASH_REDIS_URL` is unset, rate limiting and caching are no-ops.
- All dates in the user's timezone with `zoneinfo`; timestamps stored in UTC; calendar days as `date`.
- One router per area under `/api/...`; Pydantic schemas for every request and response.
- `/api/cron/*` requires `Authorization: Bearer CRON_SECRET`; `/api/telegram/webhook` checks Telegram's secret-token header.

## Checks before saying a change is done
```
cd apps/web && npm run lint && npm run test && npm run build
cd apps/api && uv run ruff check . && uv run mypy app && uv run pytest
```
Also open the app at 390px and 1440px, light and dark, and compare against the matching screenshot in `docs/design/screenshots/`.

## Content rules
- Gita text: Sanskrit/transliteration from a public-domain edition; meanings from a public-domain translation (e.g. K. T. Telang, 1882) or original simple wording. Never copy modern copyrighted translations or commentaries.
- Thoughts of the day: original lines only; never attribute a line to a real person unless verified.
- Sample/seed data is for local dev only and must be deletable.
