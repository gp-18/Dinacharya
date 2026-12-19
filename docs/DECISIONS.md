# Decisions

Newest first. One entry per decision: what, why, and what was rejected.

## 2026-12-19: Phase 1 foundations
- **Placeholder pages from one dynamic route.** `app/(app)/[section]/page.tsx` renders every unbuilt page from `src/lib/nav.ts` (the single list that also drives the side menu, tab bar and More page). A phase that builds a page adds a static route, which wins over the dynamic one. *Rejected:* 14 copy-pasted placeholder files.
- **No session reads in server render.** `proxy.ts` refreshes the Supabase cookie and redirects signed-out visitors; pages are static shells and client components fetch from the API with TanStack Query. This sidesteps the `cacheComponents` rule that `cookies()` must sit in `<Suspense>`, and every page prerenders. Only `/auth/callback` (a Route Handler) reads cookies.
- **Theme is per device.** Stored in `localStorage` and applied by an inline `<head>` script before first paint (no flash). The profile's `theme` is the starting point on a device that has never chosen one. The side menu offers Light / Dark / Auto (the mockup shows only Light / Dark; SPEC asks for system too).
- **Profile defaults live in one place:** the Pydantic `ProfileSettings` model. The row is created from it on the first `GET /api/me` (insert … on conflict do nothing); the migration has no column defaults to drift. `PUT /api/me` replaces the whole editable profile.
- **`updated_at` is maintained by a DB trigger** (`public.set_updated_at`, created in 0001) rather than ORM hooks, so it is right however a row is written. New tables call `create_updated_at_trigger()` and `enable_owner_rls()` from `migrations/rls.py`.
- **RLS policy:** one `for all to authenticated` policy per table using `(select auth.uid()) = user_id`. The API connects as the owner role and filters by `user_id` itself; RLS guards Supabase's own APIs. `profiles.user_id` references `auth.users` with cascade delete, so the migrations target Supabase Postgres.
- **JWT:** only asymmetric Supabase signing keys via JWKS (ES256/RS256/EdDSA); `aud`, `iss`, `exp` and `sub` are required. Legacy HS256 shared secrets are not supported.
- **Rate limit:** fixed 60-second window per user on writes (`INCR` + `EXPIRE NX` in one pipeline). No-op without Redis, and fails open if Redis errors, so an Upstash outage never locks the user out.
- **Typed API client without a new dependency:** a ~60-line wrapper over the `openapi-typescript` types instead of `openapi-fetch`. The API's schema is committed as `apps/api/openapi.json` (`uv run python -m scripts.export_openapi`); `npm run gen:api` builds types from it, and CI fails if either is stale. Response schemas mark defaulted fields required (`json_schema_serialization_defaults_required`) and types are generated with `--default-non-nullable false`, so responses are complete and request bodies may omit defaults.
- **Deferred until a phase needs them (YAGNI):** shadcn/ui, framer-motion, Recharts, @dnd-kit, TipTap. Quick add and Search show in the side menu disabled until Phase 2; the Close the day card waits for Phase 11; the phone's floating + waits for quick add.
- **Tooling pins:** ESLint 9 (eslint-config-next's import plugin doesn't accept ESLint 10 yet), Vitest 4 + Vite 6 (Vitest 5 / Vite 8 need Node 22.12+), and `legacy-peer-deps=true` in `apps/web/.npmrc` because npm 10.8 crashes resolving Vite's optional devtools peers. CI runs Node 22. Revisit when the local machine moves to Node 22+.
- **Extra API dependency: `tzdata`.** `zoneinfo` has no time zone database on Windows without it. uvicorn is a dev-only dependency for local runs.

## 2026-12-19: Hosting as two Vercel projects from one repo
- **What:** `apps/web` (Next.js) and `apps/api` (FastAPI) deploy as two Vercel Hobby projects with different Root Directories. The web app rewrites `/api/:path*` to `API_ORIGIN`.
- **Why:** Vercel runs FastAPI with zero config when `app` is defined in `app/main.py`. Vercel Services (one project for both) is still in beta. Two projects are simple and keep deploys independent. The rewrite means one origin for the browser, so no CORS problems for normal use.
- **Rejected:** a single project via Vercel Services (beta); Render/Railway for the API (sleeps or costs money).

## 2026-12-19: Supabase pooler in transaction mode
- **What:** `DATABASE_URL` uses the Supabase pooler on port 6543, with asyncpg `statement_cache_size=0` and a tiny or null pool.
- **Why:** serverless functions open many short-lived connections; the pooler protects the database's connection limit. Transaction mode does not support prepared statements, hence the cache setting.

## 2026-12-19: Reminders every 5 minutes via Supabase pg_cron
- **What:** pg_cron + pg_net call `POST /api/cron/reminders` every 5 minutes with a bearer secret.
- **Why:** Vercel Hobby cron runs at most once a day. The same call also keeps the free Supabase project active, since Free projects pause after about a week of low activity.

## 2026-12-19: To-dos come from goals, not from recurring tasks
- **What:** today's to-dos are generated from goal day targets and steps, plus one-off own to-dos. Anything that repeats is a habit, bill or event (RRULE).
- **Why:** Parth plans top-down (month -> week -> day) and tracks repeating things as habits.

## 2026-12-19: Auth via Supabase, verified in FastAPI with JWKS
- **What:** the browser signs in with a Supabase magic link and sends the access token as a Bearer token. FastAPI verifies it against the project's JWKS and uses `sub` as `user_id`. RLS stays on as a second line of defence.
