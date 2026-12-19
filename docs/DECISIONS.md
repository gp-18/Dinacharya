# Decisions

Newest first. One entry per decision: what, why, and what was rejected.

## 2026-12-19: Accounts and Profile
- **Email + password** is the main sign-in (Supabase Auth), with the emailed link kept as an option. Sign-up asks for a name, stored in the Supabase user's metadata; the API reads it from the JWT and names the profile on its first read. Passwords: at least 8 characters with letters and numbers (Supabase can enforce more in the dashboard).
- Password reset: `/forgot-password` emails a link that goes through `/auth/callback` to `/reset-password`; after saving, the user signs in again. The callback also accepts `token_hash` links for custom email templates.
- **Profile vs Settings:** Profile holds who you are (name, city, email, password, sessions); Settings keeps how the app behaves. Deleting an account needs the Supabase secret key on the server, so it's left to the dashboard for now.

## 2026-12-19: Phase 5 Progress
- **Registry again:** areas, summary tiles and commitments come from sources (`app/progress/registry.py`). Phase 5 registers focus time, to-dos, each number-target goal and the period's goals; habits, reading, gym, spending, savings, prep, mood and the top three register theirs later.
- **The chart measures focus:** planned = focus-kind time blocks, achieved = finished Pomodoro focus sessions, bucketed by hour (day: 6 am-11 pm widened to fit), by day (week) or by SPEC's month weeks (month). Future buckets show planned only.
- **Achievement %** = the average over areas of done / planned, each capped at 100%, so overdoing one area can't hide another. Areas where less is better (spending) are left out of it and coloured the other way round.
- **Commitment status:** done; not yet (hasn't started, or day one with nothing done); on track when progress is within 10 points of the share of the period gone; otherwise behind.
- **Pomodoro sessions** are stored now (table + POST/GET API) because Progress reads them; the timer and focus mode come in Phases 9 and 11. A finished focus session adds its minutes to the to-do's actual time and, when the goal counts hours or minutes, a goal log (`source = pomodoro`).
- Cached per user like Today; the day view's key includes the hour because "future" moves with the clock.
- Estimate vs actual and Best focus hours belong to Phase 11 and will join this page then.

## 2026-12-19: Phase 4 goal breakdown, Plans and Calendar
- **Working days live on the goal** (`goals.work_days`, 0 = Monday, default every day). Daily targets only fall on those days and weeks share the month target by their number of working days. Changing them rewrites future days only, like any other target change.
- **Editing targets:** a day's new target is stored as is and its week (monthly goals) becomes the sum of its days. A week's new target is shared out over its working days from today on; days already past keep theirs, so history stays honest. The goal's own total isn't changed by edits.
- **Re-plan** spreads (target - everything done before today) over the working days left, today included. Past targets stay, so after falling behind the cumulative plan line ends above the target; that bend is the catch-up, shown deliberately rather than rewriting the past plan.
- **Statuses:** a day is hit (done ≥ target), partly, missed, "today" (in progress), coming up, or off (no target). A week is hit once done ≥ target, otherwise in progress until it ends, then missed.
- **Carry unfinished goals** copies the month's active, unfinished monthly goals into the next month with what's left of a number target (manual and to-do goals copy as they are). A title already present next month is skipped, so pressing it twice does nothing. The old goals stay as history.
- **The Plans page keeps month navigation** instead of the mockup's Month / Week / Day switch: the tree already shows month → week → today, and the calendar has the three views. The weekly and monthly review card belongs with Sunday weekly planning in Phase 11.
- **Trips** (`trips` table): title, note, dates (optional: no dates = an idea), scene (hills, beach, lake, city, desert, snow; each a small SVG with its own palette tokens), budget, a short booking note and a packing list stored as JSON on the trip (it's only ever read and written whole). The savings jar link comes with Money in Phase 7.
- **Calendar sources are a registry** (`app/calendar/sources.py`), like Needs attention: goals (weekly goals as one "Week N goals" chip on their Monday, daily goals on their day), own dated to-dos, time blocks and trips today; events, birthdays, bills, reviews, habits and prep register theirs in later phases. Goal-made to-dos are left off the calendar because their goals are already on it. Range is capped at 62 days.
- **Drag and drop on the calendar is mouse only** (SPEC: desktop). Touch scrolls normally and a tap opens the day's agenda; keyboard users move a to-do with its editor ("Move to tomorrow") or a block from the day view's timeline. Only own to-dos and time blocks move; the rest link to their page.
- **Week starts on Monday** everywhere for now (ISO weeks, as the goals use). The profile's week_start setting will apply when Settings grows it.
- **Recharts** (listed in SPEC 2) draws the planned-vs-actual chart, coloured with CSS variables; its animation is off under reduced motion.
- **Shared CRUD helper** `core/crud.Owned` (fetch-or-404, add, patch with a pre-write check, delete), used from trips on so the coming CRUD areas don't repeat it.
- Dev note: on Windows run the web tests from a path with an upper-case drive (`C:\...`); a lower-case `c:\` cwd loads Vitest twice and every suite fails with "Cannot read properties of undefined (reading 'config')".

## 2026-12-19: Phase 3 Today page
- **Verses and thoughts ship as JSON files with the API**, not as `gita_verses` / `motivation_lines` tables (SPEC 6). They are read-only content that changes only with a code change, so a table would add a seed migration and nothing else. Day N of using the app (counted from the profile's creation, in the user's timezone) shows item N of the sequence, so nothing repeats until the list runs out, earlier days are reproducible, and no "shown" tables are needed. `gita_reads` (Mark as read, the streak) is the only Gita table.
- **Gita data** (`apps/api/app/gita/data/`, details in its `SOURCES.md`): Devanagari from the gita/gita dataset (The Unlicense), with typo fixes; IAST generated from it by script; all 700 English meanings, and Hindi meanings plus "For today" lines for the 108 curated verses, are original wording. Telang 1882 was not used because his prose doesn't line up verse by verse. The other 592 verses show the English meaning when Hindi is picked, with a note. Worth a review by a fluent reader.
- **Streak:** consecutive days marked read ending today, or yesterday if today isn't marked yet (so the streak doesn't look broken in the morning).
- **Sunrise and sunset:** the NOAA "sunrise equation" in `app/today/sun.py`, about a minute accurate, no API. The sky has four scenes: sunrise and sunset within an hour of each, day between, night otherwise; at night the moon crosses the sky. The scene's own colours live as CSS variables on `.scene[data-phase]` (SPEC 5: the hero keeps its colours in dark mode), so components still hold no hex.
- **Today summary cache:** `GET /api/today` is cached per user and day in Redis. Every write route's `WRITE` dependencies now also bump a per-user version after the write, which invalidates every cached summary at once (no key bookkeeping). Without Redis it is computed each time.
- **Needs attention is a registry** (`app/today/attention.py`): later phases register a source function; Today doesn't change. It is empty until bills, birthdays, plants and so on exist. The six tiles, Habits, Mood and the readiness % show placeholders naming the phase that fills them.
- **Timeline:** a 15-minute grid, 7 am to 10 pm widened to fit any block, 48 px an hour. Drag moves a block, its bottom edge resizes it, both snapped and saved optimistically. Keyboard: Space picks a block up, arrows move 15 minutes, Space drops; Enter opens the editor, which can also set exact times. Overlapping blocks simply overlap.
- **Clock on the client:** `useNow()` is an external store (`useSyncExternalStore`) with a null server snapshot. Next 16's prerender rejects `new Date()` in a client component, and this keeps the static shell free of build-time times.

## 2026-12-19: Phase 2 goals, to-dos, quick add and search
- **Goal-derived to-dos are made when today's list is opened**, not by cron yet (the 5-minute cron arrives in Phase 6 and will call the same `generate_goal_todos`). One `INSERT … SELECT … ON CONFLICT DO NOTHING` per source (day targets, steps planned for today, non-target day goals), backed by three partial unique indexes. Opening the day twice is harmless, and a goal to-do removed from today is *dismissed* (`dismissed_at`), not deleted, so it never comes back. Past and future days are never generated. The insert leaves `id` to Postgres (`include_defaults=False`): SQLAlchemy would otherwise evaluate the Python `uuid4` default once for the whole statement, and the conflict clause silently dropped every row after the first.
- **Default breakdown now; editing it in Phase 4.** A target goal writes week and day rows into `goal_targets` (SPEC 3.4 weeks 1-7, 8-14, 15-21, 22-end; days evenly; largest-remainder rounding, whole numbers when the total is whole). Changing the target or period rewrites only days after today, so today's to-do keeps the share it was made with. Re-plan, per-day editing and the breakdown chart are Phase 4.
- **Ticking a target to-do logs today's share** as a `goal_logs` row (`source='task'`, linked by `todo_id`); unticking deletes that row. Ticking a step's to-do ticks the step and the reverse.
- **Progress is per goal, no roll-up.** Target: logged / target. Steps and to-dos: ticked steps, or ticked goal to-dos if it has no steps. Manual: a `manual_progress` column (not in SPEC 6; it needs somewhere to live). A month goal doesn't average its weeks; that maths belongs with Progress in Phase 5. New goals default to steps and to-dos in the UI; the API default stays manual.
- **Steps are allowed on any level**, not only weekly goals (SPEC says "optional steps under a weekly goal"). A step with a planned day becomes that day's to-do. Added `todos.goal_step_id` for that link (SPEC 6 lists only `goal_target_id`).
- **Quick add only saves to-dos for now.** The parser recognises all the SPEC 3.6 kinds (habit, bill, event, expense, note) and the preview says what it saw, but until those pages exist (phases 6-9) such sentences are captured in the Inbox as typed, so nothing is lost. A sentence with no date or time goes to the Inbox, as SPEC says.
- **Search is `ILIKE` across goals, to-dos and Inbox** (8 hits each, wildcards escaped). Postgres full-text search arrives with Notes in Phase 8, when there is long text worth ranking.
- **Inbox page is capture and delete only.** Sorting items to Today, a day, a note or an expense is Phase 11.
- **Deferred in the UI:** the confetti burst on tick (Phase 12; the box pops now), the Plans Month / Week / Day switch, the climb and the breakdown card (Phase 4), the Today hero, shloka and timeline (Phase 3). Plans shows one month at a time (`?month=2026-12`, so a search hit can link to it).
- **Dates on the web are ISO strings handled as UTC midnights** (`src/lib/format.ts`), and "today" is computed in the profile's timezone. `useToday()` returns `null` while prerendering, so a static build never bakes in its own date and queries wait for the browser.
- **Dialogs use the native `<dialog>`** (focus trap, Escape, top layer for free); toasts are a ~40-line store with `useSyncExternalStore`. No UI library added.
- **Chip text tokens.** `--violet-ink`, `--blue-ink`, `--green-ink` (light and dark) are the darker accent shades the mockups use for text on tints; the plain accents fall under 4.5:1 there.
- **Typed client takes `{ params, query, body }`.** Path params and bodies are required by type when an operation has them. Still no `openapi-fetch`.
- **API tests run on real Postgres.** `pgserver` (dev-only, approved) starts a throwaway server locally; CI uses a `postgres:16` service via `TEST_DATABASE_URL`. The in-memory profile repository fake was removed: the SQL (partial unique indexes, upserts, RLS, migrations up and down) is what needs testing.
- **Amounts serialise as JSON numbers** (`Numeric(12,2)` in the DB, `Decimal` in Python), so the web never parses strings.
- **CI also runs on pushes to `master`**, the repo's actual default branch.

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
