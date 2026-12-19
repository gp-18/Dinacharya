# Phase prompts for Claude Code

Paste one at a time. Wait until a phase is done, tested and committed before starting the next. Start a fresh Claude Code session for each phase if the conversation gets long; CLAUDE.md and docs/ carry the context.

## Phase 1: Foundations
```
Read CLAUDE.md, docs/SPEC.md (sections 2, 5, 6 profiles, 7, 9 env vars, 10 phase 1, 11) and docs/design (screenshots 01 and 02, mockups Sidebar.html and Main.html for the shell and tokens). Then do Phase 1:
- Monorepo: apps/web (create-next-app, TypeScript, App Router, src/, Tailwind v4, ESLint) and apps/api (uv, FastAPI). Root README, .gitignore, .env.example in both apps, GitHub Actions CI running the checks from CLAUDE.md.
- Web: design tokens (light + dark) as CSS variables, fonts, the navy side menu with all 13 items (Inbox with a badge) and the phone bottom tab bar, light/dark/system theme without a flash, the shared motion CSS (rise, card lift, button lift, chip tilt, grow, pop, reduced-motion off), placeholder pages for every route with a friendly empty state, magic-link login with Supabase (@supabase/ssr) and a proxy.ts that sends signed-out users to /login, TanStack Query, an API client that adds the Bearer token, and /api rewrites to API_ORIGIN.
- API: settings via pydantic-settings, async SQLAlchemy engine for the Supabase pooler (statement_cache_size=0), Supabase JWT verification with JWKS, optional Redis with a per-user rate-limit dependency, GET /api/health, GET and PUT /api/me (profile), Alembic migration for profiles with RLS, pytest tests (health, auth rejects bad tokens, profile get/update), ruff and mypy config, and the Vercel entrypoint at app/main.py.
- Settings page that loads and saves the profile (name, city, timezone, currency, week start, targets, Pomodoro lengths, job-switch date, focus capacity, theme).
Plan first, then build, then run all checks and tell me exactly how to run it locally and how to deploy both Vercel projects (docs/SETUP.md).
```

## Phase 2: Goals and to-dos
```
Read docs/SPEC.md 3.1 (to-dos), 3.4 (goal levels), 3.6, 6 (goals, goal_targets, goal_logs, goal_steps, todos, inbox_items) and screenshot 01 + mockups Main.html and Plans.html. Do Phase 2: goals CRUD at month/week/day with parents; generating today's goal to-dos from day targets and steps; own to-dos; ticking logs progress; the Today to-dos card (From your goals / Your own, estimates, add input); quick add with preview (N); Ctrl/Cmd+K search and jump. Tests for to-do generation and the quick-add parser.
```

## Phase 3: Today page
```
Read docs/SPEC.md 3.1, 5 (motion), 8 and screenshot 01 + mockup Main.html. Do Phase 3: the paper-art hero with real sunrise/sunset, day dial, clouds, sun glow, birds, sparkle trail and house hop; shloka of the day (seed all 700 verses per section 8, curated sequence, English/Hindi meaning, earlier days, Mark as read, streak); thought of the day (100+ original lines, earlier days); Plan-my-day and countdown strips; tiles; goals card; Your day timeline with drag; Needs attention; habits and mood cards (wire to stub data where later phases own the data).
```

## Phase 4: Goal breakdown, Plans and Calendar
```
Read docs/SPEC.md 3.3, 3.4 and screenshots 02, 03 + mockups Plans.html and Calendar.html. Do Phase 4: month -> 4 weeks -> days breakdown with editable targets, day-cell grid, cumulative planned-vs-actual chart and Re-plan; the climb mountain; month/week/today tree; trips postcards; Calendar month/week/day with filters and drag and drop.
```

## Phase 5: Progress
```
Read docs/SPEC.md 3.5 and screenshot 06 + mockup Progress.html. Do Phase 5: Day/Week/Month planned vs achieved (summary, bars, by area, commitments), computed in the API and cached in Redis.
```

## Phase 6: Reminders, PWA, cron, Telegram
```
Read docs/SPEC.md 3.15 (Telegram), 9 and docs/SETUP.md sections 7-8. Do Phase 6: events (birthdays, anniversaries, reminders) with RRULE and offsets, web push + service worker + manifest + install hint, POST /api/cron/reminders with idempotency, morning digest, Telegram linking and commands.
```

## Phase 7: Money
```
Read docs/SPEC.md 3.10 and screenshot 04 + mockups Money.html and PhoneMoney.html. Do Phase 7: accounts (name + opening amount), income/expense/transfer with live balances, custom expense and income categories (inline add), budgets and safe-to-spend, bills, savings jars, split a bill, statement import with de-dup and rules, receipts, reports, CSV export.
```

## Phase 8: Notes
```
Read docs/SPEC.md 3.11 and screenshot 07 + mockup Notes.html. Do Phase 8: nested page tree, TipTap editor with slash menu, @-links and backlinks, tags, templates, full-text search, autosave and versions, Markdown export, Notion zip import.
```

## Phase 9: Habits, Journal, Health, Pomodoro
```
Read docs/SPEC.md 3.8, 3.9, 3.12 and screenshots 03, 05, 07, 10 + mockups Habits.html, Journal.html, Health.html, PhoneFocus.html. Do Phase 9.
```

## Phase 10: Interview prep, Family, Library
```
Read docs/SPEC.md 3.7, 3.13, 4 and screenshots 04, 05, 06 + mockups Prep.html, Family.html, Library.html. Do Phase 10, including the cross-page links in section 4.
```

## Phase 11: Productivity system
```
Read docs/SPEC.md 3.14 and screenshots 06, 08, 09 + mockups PlanDay.html, FocusMode.html, WeeklyPlan.html, Inbox.html, Progress.html. Do Phase 11.
```

## Phase 12: Motion and polish
```
Read docs/SPEC.md 5 (motion) and every mockup's <helmet> CSS. Do Phase 12: complete the motion set (confetti bursts with words, toasts, ritual step transitions, focus-mode breathing ring, inbox-zero plane), empty states, skeletons, offline view of today, imports, and a Lighthouse pass of 90+ for accessibility and best practices.
```
