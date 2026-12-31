# Dinacharya: product and build spec

An all-in-one personal planner for ONE user (Parth), used every day on a laptop and a phone (installed as a PWA). It replaces a separate expense app, Notion and a habit app, so Money, Notes and Habits must be complete enough to use on their own.

There are 13 pages sharing one data model (Today, Inbox, Calendar, Plans and goals, Progress, Interview prep, Habits, Health and self-care, Money, Notes, Journal, Family, Library) plus three guided rituals: Plan my day, Focus mode and Weekly planning. The UI must feel alive and delightful (section 5, Motion) while staying calm and fast.

Work in the phases in section 10. Do only the phase asked for, then stop, summarise what you built and how to test it. Ask before adding any paid service or any dependency not listed here. Record every important design decision in docs/DECISIONS.md.

## 1. Product in one line
One app for the whole day: a calm Today page with a daily Gita shloka and a thought of the day, goals from month to week to day with planned-vs-achieved tracking, to-dos picked from those goals plus my own, reminders for birthdays and anniversaries, money, notes, habits, interview prep, a Pomodoro timer, health, family, reading and a nightly journal.

## 2. Tech stack (use exactly this)
Monorepo with two apps.

Frontend: apps/web
- Next.js 16 (App Router, TypeScript strict), React 19, Tailwind CSS v4, shadcn/ui, lucide-react, framer-motion (step transitions and list changes only)
- TanStack Query for all API calls (typed client generated from the FastAPI OpenAPI schema with openapi-typescript)
- Recharts for charts, @dnd-kit for drag and drop, TipTap for the Notes editor
- Supabase Auth in the browser (email magic link; Google optional) with @supabase/ssr. Send the Supabase access token as a Bearer token to the API.
- PWA: app/manifest.ts and a hand-written public/sw.js (no PWA plugin)
- Vitest for unit tests

Backend: apps/api
- Python 3.12+, FastAPI, Pydantic v2 (+ pydantic-settings), uv for dependencies
- SQLAlchemy 2.0 (async) with asyncpg, Alembic migrations
- Connect to Supabase Postgres through the Supabase pooler in transaction mode (port 6543) with asyncpg statement_cache_size=0, because the API runs as serverless functions
- Verify every request's Supabase JWT against the project's JWKS (PyJWT) and scope every query by user_id. Keep Row Level Security on in Postgres as a second line of defence.
- Redis (Upstash, TLS, redis-py): per-user rate limiting, caching of Today and Progress summaries (invalidate on writes), idempotency keys for reminders and Telegram updates. Everything must still work when Redis is not configured (local dev).
- python-dateutil rrule for recurrence, zoneinfo for time zones, pywebpush for web push, httpx for Telegram
- pytest + httpx AsyncClient for tests; ruff and mypy

Hosting (all free plans)
- Vercel Hobby, two projects from the same GitHub repo:
  - web: Root Directory apps/web, framework Next.js.
  - api: Root Directory apps/api. FastAPI app object `app` in apps/api/app/main.py (Vercel looks in the project root, src/ and app/ for main.py). Dependencies in pyproject.toml.
  - The web app rewrites /api/:path* to the api project's URL (env API_ORIGIN), so the browser only ever talks to one origin.
- Supabase Free: Postgres, Auth, Storage (covers, photos, receipts), pg_cron + pg_net
- Upstash Redis Free
- Telegram Bot API (free)
- Google Calendar API (free): two-way sync of events, through httpx, with the user's own Google Cloud OAuth client
- Open-Meteo forecast API (free, no key): today's weather on the Today hero, fetched by the API with the city's rounded coordinates
- BeautifulSoup (Python) to read public IPO/GMP pages (ipomarket.in, ipomaster.net, ipoguide.in, ipo4u.in) for the private Investments page; a site that refuses or shows a robot check is left out, never worked around
- Locale: INR in en-IN format (1,23,456 with the rupee sign), timezone Asia/Kolkata, weeks run Sunday to Saturday everywhere

## 3. Pages and features

### 3.1 Today
- Hero: a paper-art landscape in SVG (layered hills with soft shadows, trees, a small house, drifting clouds) whose sky, sun or moon and colours follow the real time: sunrise, day, sunset, night. Greeting, date and city; the sun keeps to the right of the sky so it never sits behind the greeting. The greeting follows my day: "Good morning" from my wake-up time until 12, "Good noon" until 1, "Good afternoon" until 5, "Good evening" until 15 minutes before bedtime, then "Good night" (wake-up time and bedtime are in Settings). Two glass cards over the hills: today's weather (now, condition, high and low, from Open-Meteo) and the time with a sunrise-to-sunset track and "x h y m of daylight left". Compute sunrise and sunset from the city's latitude and longitude, no API.
- Shloka of the day: a new Bhagavad Gita verse every day, changing at midnight in my timezone. The order is a saved sequence (default: a curated list of the most practical verses first, then the rest in order), and no verse repeats until all 700 have been shown. Shows chapter and verse, the Sanskrit in Devanagari (Noto Serif Devanagari), the transliteration, the meaning with an English / Hindi switch, and one line "For today" that applies it. Arrows go back to earlier days' verses (never ahead of today). "Mark as read" feeds the "Read today's shloka" habit; show a reading streak.
- Thought of the day beside it: short original English lines with a one-line note, a new one every day at midnight, never repeating until the list runs out. Dots and arrows slide back through the last 5 days' thoughts; it does not auto-advance. Write the lines yourself (at least 100 in a JSON file). Never attribute a line to a real person unless the attribution is verified.
- A "Plan my day · 2 minutes" strip and a job-switch countdown strip (see 3.14).
- Six tiles linking to their pages: water, steps, reading, spent today vs budget, focus minutes, next trip.
- Goals card: each monthly goal with its progress and what this week holds for it, linking to the goals tree.
- "Your day" timeline: time blocks (focus, family, errands, health, reading), to-dos with a time, calendar items with a time, and free gaps; busy-hours bars above it. Blocks and to-dos drag to move or resize; calendar items open the calendar. Things that overlap sit side by side; what lasts all day (birthdays, bills, trips) is a row of chips on top.
- Today's to-dos in two groups. From your goals: today's share of the active monthly and weekly goals (their day targets and tasks) is offered, each showing its goal chain (e.g. Calendar -> Ship planner v1). "+ To-dos" picks one into my list, at my next free time; taking it out offers it again. Ticking one logs progress to that goal. Nothing from a goal becomes a to-do by itself. Your own: one-off to-dos I add for today with quick add or the input under the list; unfinished ones can move to tomorrow in Close the day. A to-do added here goes into my next free time (I can pick another time, a length, or no time), and "Set time" does the same for any to-do without one; it then shows in Your day and reminds me 10 minutes before. There is no separate recurring-task list: anything that repeats is a habit, a bill or an event.
- Now card: the block happening now and the next one ("in 45 m"), today's top three with ticks, and Start focus on the current block's to-do (or the first open top-three item); "Plan my day" when there's no top three. A 3-6-9 card shows today's progress and streak.
- Cards can be hidden and reordered per device (Settings → Today on this device); on a laptop the hero, Now, shloka, strips and tiles stay on top, the rest in two columns.
- Pomodoro card (with a "Full-screen focus mode" button), Needs attention (bills due, birthdays without a gift, plants overdue, reading behind, revisions due, reviews due, people to call), habits with streaks, mood this week with today's picker.

### 3.2 Inbox
See 3.14.

### 3.3 Calendar
- Month, week and day views. Goals, dated to-dos, events, birthdays, anniversaries, bills, trips, reviews, habits and prep blocks, each in its own colour with filter chips.
- Drag and drop to another day (desktop). Clicking or tapping a day opens it, past or future: its Your day, with Add to-do, Add event and Add block, beside its to-dos. Back returns to the month or week.
- Goal work shows on the days ahead too: the day's share of each number target and the steps planned for it, as one chip in the month ("3 from your goals", or its name when there's one) and in that day's to-dos, where each can be given a time.
- Events have an optional end time and last day (overnight and several-day events), and can be kept in another time zone (a weekly call set in New York time).
- Two-way sync with the main Google calendar (Settings → Google Calendar): events, birthdays, anniversaries and reminders. A change here goes over at once, a change there arrives with the 5-minute job, and the latest change wins. To-dos, goals, habits and time blocks stay here. An event with a time that comes from Google also gets a reminder here, 30 minutes before.
- Side panel (month and week): this month's, this week's and today's goals.

### 3.4 Plans and goals
- The goals tree is the page's main part. The month is the top box, its weeks are its children, and clicking a week opens its seven days below it. Lines join them, the open path in blue. It opens on today's month, week and day; arrows go to any other month and "Today" comes back. Wide screens draw it top to bottom; phones and tablets run it down the side, with what's open right under its box.
- Each box asks one question. Month: "What do you want to achieve in January?" Week: "To get there, what will you achieve this week?", under each monthly goal. Day: "What do you want to do today?", under each weekly goal, with "+ To-dos" on every task, and the day's to-dos beside it. A task planned for another day of the week can be done on this one ("Do it Wed").
- Weeks run Sunday to Saturday. A week that crosses two months belongs to the month with most of its days (its Wednesday), so a month's plan is always 4 or 5 whole weeks: January 2027 is 3 to 30 January.
- Goal levels: month, week, day. A weekly goal belongs to a monthly one and holds the tasks, each on a day or on none yet. It's finished by ticking it.
- Progress modes: manual, from linked to-dos, or a numeric target (40 hours, 60 problems, 10,000 rupees) fed by logs.
- Finished weekly goals move the monthly goal they feed: as one of the month's weeks (or one more part, when the goal has steps of its own), or by the amount logged when both count the same unit. A goal set by hand stays by hand. Daily goals only link to their week.
- Goal breakdown (main feature): a monthly target splits over the weeks and days of the month's plan, and each week splits into daily targets on the days I choose (default every day). Every week and day target is editable. Show the month bar with a marker for where the plan says I should be today, a card for each week with target, done and status (hit, missed, in progress, coming up), a grid of day cells coloured hit / partly / missed / coming up with "done / planned", and a cumulative planned-vs-actual line chart. A "Re-plan" button spreads any shortfall over the remaining days.
- "The climb": monthly goals as flags up a paper mountain, placed by progress.
- Carry unfinished goals to the next month.
- Trips as postcards (scene, dates, packing progress, budget, savings jar, packing list).
- Weekly review (links to the Weekly planning ritual) and monthly review (last day).

### 3.5 Progress (planned vs achieved)
- Day / Week / Month tabs.
- Summary: overall achievement %, focus time, to-dos, prep, average mood for the period.
- Chart: planned vs achieved bars (day = by hour block, week = by day, month = by week), with % per bar and future periods shown as planned only.
- By area: focus time, to-dos, DSA problems, system design hours, reading, gym, spending, savings: done vs planned.
- Commitments list: what I said I'd do in that period (top three, weekly goals, monthly goals) with status: done, on track, behind, not yet.
- Estimate vs actual and Best focus hours cards (see 3.14).
- Year in review (`/review`, linked from Progress and Search): focus hours (and the best month), to-dos done, habit check-ins and the top three habits, journal days with average mood and up to three mood-5 days with what went well, money spent, earned, saved % and top categories, pages read and books finished, shlokas read, full 3-6-9 days, and manifestations that came true. Earlier years with the arrows. A push at 8:30 pm on 31 December (after the month in money) under the morning-brief switch.
- Patterns card: over the last 8 weeks (today left out), how days differ when I slept my sleep target or more (mood, focus minutes), worked out (mood) or focused 60+ minutes (to-dos done). Shown only with 5+ days on each side and a difference worth noticing (mood 0.3, focus 15 m and 15%, to-dos 1 and 20%), with a note that it's a comparison, not a cause.
- Planned values come from time blocks, goal day targets and habit targets; achieved values from completions, Pomodoro sessions and logs. Compute in the API and cache in Redis.

### 3.6 To-dos (from goals, plus my own)
- Fields: title, notes, date, optional time, estimate, priority, goal, tags, pinned to top three, pomodoros planned.
- Goal-derived to-dos: every day lists what the goals ask for (day targets and tasks) without saving it. Picking one makes that to-do, on that day; taking an open one out deletes it and it's offered again, while a ticked one keeps its progress. Changing a goal's targets updates future days only. Ticking a goal to-do writes a goal_logs row.
- Recurrence engine (RFC 5545 RRULE, expanded with dateutil in my timezone): daily, weekdays, chosen weekdays, every N days, monthly on day N or "last Friday", yearly; ends never, on a date or after N times. Used by habits, bills, events, reminders and chores, not by to-dos.
- Quick add (press N anywhere, and from Telegram) parses plain sentences and previews before saving: "Call Rahul 7pm", "Gym every Mon Wed Fri 7am" (habit), "Pay internet on 5th every month 999 #bills" (bill), "Mom's birthday 22 Dec" (event), "Spent 340 on lunch upi" (expense), "Note: rate limiter ideas" (note). Anything without a date goes to the Inbox.
- Ctrl/Cmd+K: jump to any page, search everything (to-dos, notes, transactions, people), run actions.
- Voice: a mic button in quick add turns speech into the sentence (the browser's own recognition, English (India)); I check the preview and save. Hidden where the browser has no speech recognition.

### 3.7 Interview prep
- Tracks with progress: DSA (Top 150 by pattern), system design topics, Core CS (OS, CN, DBMS), LLD, Python OOP; prep streak; the job-switch countdown in the header.
- DSA: import the problem list from CSV (title, pattern, link, difficulty). Per problem: status, date solved, notes, time taken. Patterns list with solved / total.
- Spaced revision: a solved problem comes back 1, 3, 7 and 21 days later; "Struggled" resets it to 1 day. A "Revise today" list with Solved it / Struggled buttons.
- System design: topic checklist; each topic links to its Notes page.
- Today's prep built automatically: 1 h system design, N DSA problems, revisions due, an LLD item. A missed prep block moves to the next free slot instead of disappearing.
- Mock interview log with score and notes.

### 3.8 Habits (replaces my habit app)
- Frequency: every day, X times a week, or chosen weekdays, from a start day I pick (today unless I change it; it can be ahead). A habit is asked for only on its own days from its start day on: the Today list, the counts, routines and reminders leave it out on every other day. The Habits page keeps those under "Other days" with the next date, to open and edit, with no check-in. Check-in with one tap, undo, optional count (e.g. 8 glasses).
- Streaks, best streak, completion % for 12 weeks, a 12-week heatmap per habit, two streak freezes a month.
- Reminders per habit, 10 minutes before its time (like timed to-dos), only while it's still open; a planned day off (today or up to a week ahead, daily and weekday habits) pauses the streak instead of breaking it, isn't counted against completion or Progress, silences that day's reminder and costs no freeze; auto-habits that tick themselves (reading pages, shloka read, gym from workouts, journal written, 3-6-9 complete).
- Better reminder times: when a habit has 5+ same-day check-ins in the last 4 weeks and its usual time (the median, to 5 minutes) is 30+ minutes from its reminder, or it has no reminder, the Habits page suggests "Remind at 7:35 am" (one tap) or can be dismissed on that device.
- Routines: habits done together (Morning: water, shloka, walk, 3-6-9) as one checklist ticked on one screen (/routine), in the order I choose. A routine can have one reminder, listing what's left, which replaces its habits' own reminders. A habit is in one routine at most; removing a routine keeps its habits. Today's Habits card shows routines first.
- Archive, reorder, colours; import from my old app's CSV export.

### 3.9 Health and self-care
- Water (target, add/undo, reminders), steps (manual for now), sleep (7-night bars, bedtime reminder), today's workout (exercise checklist feeding the gym goal), editable self-care checklist, weekly meal plan whose ingredients go to the groceries list.

### 3.10 Money (replaces my expense app)
- Accounts: as many as I want with just a name and an opening amount (e.g. Union Bank, SBI, Kotak, Cash); an optional type (bank, cash, card, wallet). Balance = opening amount + income - expenses +/- transfers.
- Balances carry over: each month an account card shows what was brought forward from the month before (or the opening amount, in its first month), money in, money out, and the balance: now for this month, the closing balance for a past one. A month before the account was added says when it was added. The page header shows the same for all accounts.
- Every entry is an Expense, an Income or a Transfer. Expense: amount, paid from (account), expense category, note, date. Income: amount, received in (account), income category (Salary, Freelance, Interest, Refund...), note, date. Transfer: amount, from account, to account, note (e.g. an ATM withdrawal moves money from Union Bank to Cash). Add one in three taps; also by Telegram or quick add.
- Categories are mine: separate expense and income lists that I can add to (also inline while adding an entry), rename, archive and reorder, each with an optional monthly limit and optional sub-categories.
- Limit alerts: a push and Telegram message when a category reaches 80% of its monthly limit and again at 100%, once each a month.
- Subscriptions: a payment to the same merchant 3+ months in a row, once a month, around the same day and amount, that isn't a bill yet, is offered under Bills as "Add as bill" (or dismissed on that device).
- Month summary: income, expenses, saved (and % of income), overall monthly budget, today vs daily budget, "safe to spend per day" = (budget - spent) / days left.
- Bills: recurring, with due dates, the account they're paid from, reminders and status; paying one creates the transaction and removes it from the calendar.
- Savings jars with goals, linked to trips or goals.
- Split a bill: shares per friend, "friends owe you" and "you owe", settle up.
- Import a bank statement (CSV or XLSX) with column mapping, duplicate detection (hash of date + amount + description) and rules that auto-categorise by merchant ("SWIGGY" -> Food). Import my old expense app's CSV export once.
- Receipt photo per transaction (Supabase Storage). Search and filters (date, category, account, merchant, amount).
- Reports: category bars, daily spend, merchants, last 6 months, income vs expense. CSV export.

### 3.11 Notes (replaces Notion)
- Nested pages (any depth) in a sidebar tree, favourites, drag to reorder or nest, archive and trash.
- TipTap block editor: headings, paragraphs, bullet, numbered and check lists, toggles, quotes, callouts, code blocks, tables, images, dividers, and a "/" menu to insert blocks. Markdown shortcuts while typing.
- @-links to to-dos, goals, people and other pages; backlinks panel ("Linked from"); tags.
- Templates (meeting notes, study notes, trip plan, reading notes); a page can be created from a template.
- Full-text search with Postgres tsvector, shown in Ctrl/Cmd+K.
- Autosave every few seconds, simple version history (last 20 saves), Markdown export per page.
- Notion import: upload Notion's Markdown and CSV export (zip); keep page nesting, headings, lists, checklists and images.

### 3.12 Journal
- One entry per day with a fixed template: (1) What good happened today? (2) What bad happened today? (3) What did I improve from yesterday to today? (4) What am I thankful for today? (5) A note to my future self. Plus today's mood (Low, Meh, Okay, Good, Great = 1 to 5).
- Past entries: a list of earlier days, newest first, with a mood dot and the first line; a reader showing that day's five answers and mood; earlier/later day buttons; a calendar to jump to any date; search across all entries.
- Weekly mood = the average of that week's daily moods (show the word for the rounded average, the number, each day's mood, best and worst day). Monthly mood the same way.
- 30-day mood line chart, last 8 weeks of weekly mood, a year in pixels (12 months x 31 days coloured by mood), writing streak, nightly reminder.
- "A note to my future self" resurfaces on Today one month later.

### 3.13 Family and Library
- Family: whose-turn chores that rotate, birthdays and anniversaries (yearly, countdown, reminder offsets, on the calendar), shared lists, keep-in-touch rhythms, plants with watering rhythm.
- Library: current book with page progress and estimated finish date, Log pages (ticks the Read habit), up-next shelf, learning log and a 12-week learning heatmap.

### 3.14 Productivity system
- Inbox: one place for everything captured without a date (quick add without a date, Telegram, focus-mode distraction notes, typed on the page). Each item can go to Today, a chosen day, a note, an expense, or be deleted. Sorted during Close the day; an "Inbox zero" state when empty; a count badge in the side menu.
- Plan my day (2 minutes, suggested on the first open each morning, linked from a strip on Today): step 1, star up to three items from goal to-dos, my own to-dos and the Inbox (they become the top three); step 2, a capacity check: free time today from the calendar and time blocks, focus capacity = free time x focus_capacity_ratio (default 0.7), planned = sum of estimates plus habits, a red warning saying how much to untick when over, and a line naming any areas whose estimates were scaled ("Times include +40% for DSA…"); unticked items move to tomorrow; step 3, items are placed in the timeline with hard work in my best focus hours, then it offers to start the first focus block.
- Focus mode: full screen (the screen stays on while the timer runs); one task with its goal chain, estimate and time logged so far; a large timer ring with a slow breathing glow; start, pause, reset, take a break; the task's step checklist; optional background sound (rain, cafe, lo-fi from local audio files); a Distraction notes box that parks a thought in the Inbox without leaving; a notice that notifications are paused.
- Gentle rescheduling: a to-do put off to a later day 3 or more times (and still without a time) gets "Moved 3 times: break it down, schedule it, or drop it?"; Break it down swaps it for a 15-minute first step, Schedule it opens the editor, Drop it removes it.
- Don't miss twice: a goal to-do or habit missed yesterday appears first today with a red "Don't miss twice" chip and a smaller version (1 problem instead of 2). Finishing it keeps the streak.
- Estimate vs actual: every to-do has an estimate and Pomodoro sessions measure actual time. Progress shows estimate, actual and the % difference per area over 4 weeks, overall accuracy and its trend, and future estimates are scaled for areas I underestimate (e.g. DSA +40%).
- Best focus hours: completed pomodoros by hour of day over 4 weeks as a bar chart; when the setting is on, Plan my day puts hard work (DSA, system design, deep coding) in the best 2-hour window.
- Weekly planning (guided, about 20 minutes; on Saturday it plans the week ahead, on other days the current one): 1 review (planned vs achieved %, focus time, average mood, estimate accuracy, wins from the journal, misses, to-dos done of all, focus and mood against the week before, each habit's days kept and streak, own to-dos still open with how often they were moved and one button to carry the ticked ones into the week, one lesson to carry forward); 2 next week's targets, suggested as what is left of each monthly goal divided by the weeks left, adjustable with - and +, and a goal for the week under each monthly goal without a number; 3 split into days, skipping days I switch off (trips, rest) and re-spreading targets; 4 lock in, with confetti. Week targets feed goal_targets.
- Job-switch countdown: a target date (default 1 Mar 2027) with days left and an interview readiness % (weighted from DSA solved / 150, system design topics / 24, LLD progress and the mock interview average), shown on Today and on Interview prep.
- Close the day: move unfinished to-dos to tomorrow, sort the Inbox, open the journal template, show tomorrow's first block.

### 3.16 Savings
- One challenge, "A lakh in a year": ₹75 in week 1, the same step more every week (about ₹3,770 in week 52), and the 52 weeks add up to ₹1,00,000 exactly (amounts in whole multiples of ₹5).
- Weeks run Sunday to Saturday from the week I pick. A chart of 52 boxes, each with its amount and the Saturday it's due: tap a box when its money is put away, in any order; I'm on track when the ticked boxes are at least the weeks begun. One button ticks the smallest open box. "Start over" clears it.
- Reminder: Saturday at 8 pm (my timezone), by push and Telegram, when the boxes ticked are fewer than the weeks begun, saying what to put aside or how much to catch up.

### 3.17 Investments (private)
- IPOs and the grey market, behind my login only (noindex). The API reads the public GMP pages twice a day (9:41 am and 6:11 pm IST, pg_cron) and on "Refresh now" (at most every 30 minutes), and keeps the latest good result. If no site gives a GMP, the old figures stay; the page says when the figures were updated and marks them out of date after 36 hours.
- Each IPO card: name, exchange, segment and a status label (Opens 28 Dec, Open, Closes today, Allotment today, Closed, Listed); GMP in rupees and per cent (median of the sites) with its change since the last check and a small trend line; IPO price, listing price from GMP, bidding, allotment and listing dates, lot size, issue size; "You invest → You may get" for one application (1 lot mainboard, 2 lots SME) with the profit or loss; allotment chance ("About 4 in 10 people") from applications ÷ lots reserved, else retail times subscribed; expected gain per application (chance × profit); a warning when the sites disagree by over 5% of the price; each site's figure with its age, flagged at 2 days old; "Check your allotment" (the registrar's https link) from the allotment date.
- Filters: SME (default), Mainboard or All; stage; company search. Sort: best expected gain (default), highest GMP, best allotment chance, latest closing.
- Beside the list: best bets by expected gain, money blocked by my bids, and what's coming up.
- My applications: "I applied" (lots, at the IPO price) on an open IPO; then "Got shares" (how many) or "Not allotted"; on listing day a selling plan; then "I sold" at a price, giving the profit. Totals: applied, got shares in x of y, profit from sales, money blocked.
- Selling plan: the price the grey market expects (and the sites' range) and the day's limit (5% for SME and issues up to ₹250 crore, 20% above; SME can't open over 90% above the price). After I enter the opening price: if it opened at or above the GMP price, sell half at the open, a stop-loss for the rest at the opening price, and a sell order for the rest at the day's upper limit, which is the most it can make that day; if it opened between my price and the GMP price, sell at the open or hold with a stop-loss at my price; if below my price, the loss now versus the lowest it can go. Each step shows its price and profit. A plan, not advice.
- Reminders for each application, by push and Telegram: 3:30 pm on the closing day (approve the UPI mandate by 5 pm), 6 pm on the allotment day (until marked), 9:30 am on the listing day with the GMP's price.
- Never invent a missing GMP, date or count; "not available" is never ₹0. The disclaimer stays on the page.

### 3.18 Manifestation
- What I'm manifesting: write anything (up to 4,000 characters each), as many as I like, a new one on top; "Reorder" puts them in my own order (drag, or up and down arrows; every move is saved); edit, delete (tap twice), and mark one "It came true" (shows the date; can be undone); a count of how many came true.
- Today's 3-6-9: choose today's line (present tense, up to 300 characters), then write it 3 times in the morning (until noon), 6 in the afternoon (noon to 5 pm) and 9 in the evening (from 5 pm). The current session is highlighted but any can be written; lines can't be written until the line is chosen; a tick shows when a written line matches today's line. Saves as I type (and offline, through the outbox). 18 lines complete the day; a streak counts complete days in a row (today still open doesn't break it), with the best streak and the last 14 days as dots. Only today can be written; earlier days are read-only.
- A habit can tick itself when today's 3-6-9 is complete (habit source "When today's 3-6-9 is complete"); it unticks if a line is cleared. Manifestations show in Ctrl/Cmd+K search. Today has a 3-6-9 card.
- Reminders (Settings → What to send → 3-6-9): 30 minutes after wake-up, 2 pm and 7 pm, only while that session isn't written and only if I've done a 3-6-9 in the last 14 days.

### 3.15 Everywhere
- Desktop: navy side menu with Inbox (with a count badge) and the other 15 pages under four headings (Plan: Today, Inbox, Calendar, Plans and goals, Progress; Track: Habits, Health, Money, Savings, Investments; Grow: Interview prep, Journal, Manifestation, Library; Life: Notes, Family). The phone's More page starts with search and Close the day, then uses the same headings. Quick add (N) and Search and commands (Ctrl/Cmd+K) sit at the top; only the page list scrolls. A fixed footer holds a Close the day card, my name (opens the profile) with a Settings button beside it, and the Light/Dark/Auto switch.
- Phone under 768px: bottom tab bar (Today, Calendar, Focus, Money, More) and a floating + for quick add. Ticking a to-do or habit gives a short buzz; a to-do row swipes right to tick and (own to-dos) left to move to tomorrow; in the installed app, pulling down at the top of a page refreshes it. On Manifestation only the current 3-6-9 session starts open. The installed app has shortcuts on its icon (long-press): Quick add, Start focus, Add expense, Tonight's journal.
- Telegram bot: link my account with a one-time code from Settings. Free text goes to quick add; /today lists today's plan; /spent 340 lunch adds an expense; /done 2 ticks item 2; reminders, the morning brief and the month in money are also sent here. Reminders have buttons: ✓ Done (to-dos and habits), Snooze 10 min, and Tomorrow → (own to-dos), and "+1 glass" on water; the buttons disappear once used. Replying to tonight's journal reminder (or /journal and a line) writes it into that day's "what went well", and "mood 4" in it sets the mood. Every Sunday at 9 pm the bot sends a JSON backup of everything (the same file as Export), switchable under What to send. The same file is also saved to a private Supabase Storage bucket every Sunday (last 8 kept, listed in Settings with Back up now).
- Settings: name, city, timezone (or "Use my location": a per-device opt-in that moves city, coordinates and time zone after a move of 10 km or more, nearest city from a bundled GeoNames list), currency, targets, Pomodoro lengths, budget, reminder defaults, theme, notifications on this device, Telegram link, job-switch target date, focus capacity ratio, best-hours scheduling on/off, JSON export and import of everything.

## 4. How pages connect
- Logging reading pages ticks the Read habit; marking the shloka read ticks its habit; a workout ticks Gym; writing the journal ticks Journal.
- Goal logs (hours, problems, savings) fill the goal breakdown and Progress; a finished weekly goal's count towards its monthly goal too.
- The meal plan fills the groceries list; paying a bill creates a transaction; jars feed saving goals.
- Pomodoro sessions add to the to-do, its goal and focus time.
- Birthdays, anniversaries, bills, trips, plants, people, revisions and reviews feed Needs attention and the calendar.
- Notes can be linked from to-dos, goals and prep topics, and show backlinks.

## 5. Design
- Match the mockups in docs/design (screenshots + HTML sources). Bright and calm. Colours as CSS variables (Tailwind v4 @theme), never hard-coded in components.
- Light: background #f2f4fa; cards white, 1px #e4e7f1 border, 22px radius, soft shadow; ink #0e1530, secondary #4a5272, muted #5d6480; primary #3451e8. Tile tints: sky #e3f0ff, lavender #eeeaff, sand #fff4d4, sage #ddf5ea, peach #ffe9ef. Accents: violet #7c5cff, green #0e9f6e, amber #d48a00, coral #e5486a, sky #1d8fe1. The shloka card is warm paper (#fff8ec); the thought card and side menu are navy (#0e1530).
- Dark theme from the same variables (background #0b0f1e, surface #141a2e); the hero scene keeps its own colours.
- Fonts with next/font: Geist (UI), Instrument Serif (headings, big numbers), Noto Serif Devanagari (Sanskrit and Hindi), Geist Mono (code in notes).
- Everything except uploaded covers, photos and receipts is drawn in code (SVG/CSS).
- Motion, in the spirit of the Dayline template (CSS for most of it, framer-motion for step transitions and list changes; springy curve cubic-bezier(.34,1.56,.64,1) for hovers, cubic-bezier(.22,1,.36,1) for entrances; each effect under 1 second except ambient ones):
  - Sections rise in on page load with a short stagger; cards lift 3px with a blue-tinted shadow on hover; buttons lift on hover and press in on tap; chips tilt slightly on hover; progress bars and rings grow from zero.
  - Ticking a to-do pops its check box and fires a small confetti burst with a word (Nice!, Done!, Streak saved); habits pop on check-in; saving a money entry pops a toast and updates the account balance.
  - Today's hero: drifting clouds, a softly glowing sun, birds crossing, a sparkle trail that follows the pointer, and a house that hops when tapped.
  - Focus mode: a breathing ring and twinkling stars. Rituals slide between steps; weekly planning ends with falling confetti; Inbox zero shows a floating paper plane.
  - Under prefers-reduced-motion every animation, confetti, sparkle and auto-advance is off; the UI shows the final state immediately.
- Form controls follow the theme too: dropdowns, date and time pickers, sliders, tick boxes and confirm dialogs are the app's own (components/ui), opening beside the field on a laptop and as a bottom sheet on a phone. Never the browser's default menus or pop-ups.
- Accessible: real buttons and labels, 44px touch targets, 4.5:1 text contrast.

## 6. Data model (Postgres, Alembic migrations)
Every table: id uuid primary key, user_id uuid not null (from the JWT), created_at, updated_at. RLS on with user_id = auth.uid().

- profiles: display_name, city, lat, lng, timezone, currency, targets (water, steps, sleep_hours, pages_per_day, dsa_per_day, hld_minutes), pomodoro settings, digest_time (unused since the morning brief follows wake_time), telegram_chat_id, apply_target_date, focus_capacity_ratio (default 0.7), best_hours_on (bool), theme
- goals: title, period ('month'|'week'|'day'), period_start, parent_id, progress_mode ('manual'|'tasks'|'target'), target_value, unit, status, color
- goal_targets: goal_id, level ('week'|'day'), date, target_value (generated by the breakdown, editable)
- goal_logs: goal_id, date, value, source ('manual'|'pomodoro'|'task'|'prep'|'transaction'|'reading')
- goal_steps: goal_id, title, planned_date, done_at (optional steps under a weekly goal)
- todos: title, notes, date, time, source ('goal'|'own'), goal_id null, goal_target_id null, est_minutes, actual_minutes, smaller_version_of uuid null, pinned, done_at, moved_from_date
- time_blocks: date, start_time, end_time, title, kind, todo_id null
- events (event | birthday | anniversary | reminder, rrule), reminders, notification_log (unique on source + occurrence + offset), push_subscriptions
- trips, reviews
- gita_verses: chapter, verse, sanskrit, transliteration, meaning_en, meaning_hi, apply_en, source (seed all 700 verses once; see section 8); gita_sequence: position, verse_id; gita_reads: verse_id, read_on
- motivation_lines: text, note, active; motivation_shown: line_id, shown_on
- prep_items: track ('dsa'|'hld'|'core'|'lld'|'oop'), title, pattern, url, difficulty, status, solved_on, minutes, note_page_id
- prep_reviews: item_id, due_on, round, result ('easy'|'hard'|null); mock_interviews: date, kind, score, notes
- habits: name, color, frequency ('daily'|'weekly_count'|'weekdays'), times_per_week, weekdays int[], target_count, rrule, source ('manual'|'reading'|'shloka'|'workout'|'journal'), archived, sort_order; habit_logs: habit_id, log_date, count; habit_freezes: habit_id, month, used
- daily_logs: log_date, water, steps, sleep_hours, energy
- workouts, self_care_items, self_care_logs, meal_plans
- journal_entries: entry_date (unique per user), mood (1-5), good, bad, improved, thankful, future_note
- accounts: name, kind ('bank'|'cash'|'card'|'wallet'), opening_balance, due_day null, archived, sort_order
- categories: name, kind ('expense'|'income'), parent_id, color, monthly_limit, archived, sort_order
- transactions: kind ('expense'|'income'|'transfer'), account_id, to_account_id, amount numeric(12,2), category_id, merchant, note, date, bill_id, receipt_path, import_hash unique
- categorize_rules: match_text, category_id; bills (title, amount, account_id, category_id, rrule, autopay); bill_payments; budgets; savings_jars; jar_moves
- splits: transaction_id, title; split_shares: split_id, person_id, amount, settled_on
- pages: parent_id, title, icon, content jsonb (TipTap JSON), search tsvector (generated), tags text[], favourite, archived, sort_order; page_versions: page_id, content, saved_at; page_links: from_page_id, to_type, to_id
- pomodoro_sessions: todo_id, goal_id, kind ('focus'|'short'|'long'), started_at, ended_at, planned_min, focused_min (pauses excluded), completed, steps jsonb, sound
- savings_challenges: start_date (a Sunday), one per user; savings_deposits: challenge_id, week (1-52, once each), saved_on
- people, chores, lists, list_items, plants, books, reading_logs, learning_topics, learning_logs
- inbox_items: text, source ('typed'|'quick_add'|'telegram'|'focus_note'), captured_at, sorted_to ('today'|'day'|'note'|'expense'|'deleted'|null), sorted_at
- day_plans: date (unique per user), top_three uuid[], planned_minutes, capacity_minutes, planned_at
- weekly_plans: week_start (unique per user), lesson, days_off int[], locked_at
- telegram_link_codes: code, expires_at

## 7. API rules (FastAPI)
- Routers per area under /api: today, inbox, todos, goals, progress, prep, habits, health, money, notes, journal, family, library, calendar, search, settings (me), cron, telegram.
- Pydantic schemas for every request and response; OpenAPI is the contract for the frontend's generated types.
- All date maths in the user's timezone with zoneinfo; store timestamps in UTC and calendar days as date.
- Rate limit writes per user with Redis (for example 30 a minute); cache /today and /progress per user and day, and invalidate on writes.
- Idempotency: reminders use notification_log plus a Redis SET NX key; Telegram updates are de-duplicated by update_id.
- Pomodoro: the client stores start time and planned end and computes time left from the clock, so the timer stays right in a background tab or a locked phone; the API stores finished sessions.
- Tests: recurrence expansion, quick-add parser, goal breakdown and re-plan, goal-derived to-dos, planned-vs-achieved maths, weekly mood average, spaced revision dates, budget maths, account balances with transfers, statement import de-duplication, sunrise/sunset, chore rotation, capacity check, estimate scaling.

## 8. Content sources
- Gita: the Sanskrit and transliteration are public domain; seed them from a public-domain edition. For meanings, use a public-domain translation (for example Kashinath Trimbak Telang's 1882 English translation) and/or write simple original meanings in English and Hindi. Do not copy modern copyrighted translations or commentaries. Store the source of each meaning in the source column.
- Thoughts of the day: original lines written for this app.

## 9. PWA, notifications, cron and Telegram
- Manifest: name "Dinacharya", start_url "/today", display "standalone", theme colour, 192px, 512px and maskable icons. public/sw.js handles push and notificationclick. Settings has "Enable notifications on this device"; on iPhone show the Add to Home Screen hint first.
- POST /api/cron/reminders runs only with Authorization: Bearer CRON_SECRET. It sends everything due in the last 5 minutes (to-dos with a time, birthdays, anniversaries, bills, plants, people, habits, water, bedtime, journal, revisions, Saturday-night savings) by web push and Telegram, logs each send, deletes dead push subscriptions, sends the morning brief at my wake-up time (weather, to-dos, the first timed thing, habits due) and, at 8 pm on a month's last day, the month in money (spent vs last month, earned and saved, top categories, any category over its limit). POST /api/cron/alarms (every 15 seconds via pg_cron, only when an alarm is due) pushes the focus timer's "Focus done" and "Break over" at the session's end, set by PUT /api/pomodoro/alarm when a session starts or resumes and cleared on pause or reset. Snoozed reminders come back 10 minutes later: each push carries a signed token for its "Snooze 10 min" button (single-use; Android and desktop; iPhone shows no buttons), posted by the service worker to POST /api/reminders/snooze. Water pushes have "+1 glass" (each reminder counts once). To-do and habit pushes also have "✓ Done", which ticks the item from the lock screen (POST /api/reminders/done, same token). The bedtime reminder (30 minutes before bedtime) is the evening nudge: when something is still open (to-dos, habits, the Inbox, no expense logged today, journal not written) it lists it and opens Close the day, still as one push.
- Planning nudges, each only when there's something to do: focus block starting (opens focus on its task) and any other time block 10 minutes before, Plan your day (wake-up + 1 h, if not planned), the 1 pm top-three check, streak at risk (8 pm, 7+ days), Saturday 6 pm planning (if next week isn't locked); "Don't miss twice" items are a line in the morning brief. Settings → What to send switches each kind off; quiet hours (bedtime to wake-up) hold all but timed to-dos, events, time blocks, bills and IPO dates until the morning; reminders due during a focus session arrive when it ends.
- Share target: Dinacharya is in Android's share menu (/share). Shared text with an amount (a UPI, bank or card message) opens a filled-in expense or income to check and save; anything else becomes an Inbox item.
- Offline: quick add, new money entries, habit ticks and Inbox captures made without a connection wait on the device and are sent in order when it's back; the offline banner says how many are waiting.
- Supabase pg_cron + pg_net calls that route every 5 minutes. Do not use Vercel crons for reminders (Hobby runs them once a day). The one exception is the watchdog, GET /api/cron/watch, once a day: it warns me when the pg_cron job has stopped. Settings shows when reminders last ran, and a banner appears when they are over 20 minutes late.
- POST /api/telegram/webhook checks Telegram's secret_token header, then handles the commands in 3.15.
- Env vars (list them in apps/web/.env.example and apps/api/.env.example):
  - web: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY, API_ORIGIN (URL of the api project; used by the /api rewrite)
  - api: DATABASE_URL (pooler, port 6543), SUPABASE_URL, SUPABASE_JWKS_URL, SUPABASE_SECRET_KEY, UPSTASH_REDIS_URL, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT, CRON_SECRET, TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, ALLOWED_ORIGINS

## 10. Phases (one at a time)
1. Monorepo, design tokens, fonts, side menu and phone tab bar, light/dark, motion base; FastAPI skeleton with JWT auth, DB pool and Redis, /api/health and /api/me; profiles migration with RLS; magic-link login; Settings page saving the profile; deploy both apps.
2. Goals (month, week, day) with targets, goal-derived to-dos plus my own, quick add, Ctrl/Cmd+K, and the Today list.
3. Today: hero and day dial, shloka of the day (seed 700 verses), thought of the day, timeline, tiles, Needs attention.
4. Goal breakdown (month -> weeks -> days, re-plan, chart), Plans page and Calendar with drag and drop.
5. Progress page (planned vs achieved for day, week, month).
6. Reminders: birthdays, anniversaries, web push, PWA install, 5-minute cron, Telegram bot.
7. Money: accounts, income/expense/transfer, custom categories, budgets, bills, jars, splits, statement import, reports.
8. Notes: page tree, TipTap editor, links and backlinks, search, templates, Notion import.
9. Habits, Journal (template, past entries, weekly mood, year in pixels), Health and self-care, Pomodoro.
10. Interview prep, Family, Library, and the cross-page links in section 4.
11. Productivity system: Inbox, Plan my day with the capacity check, Focus mode with distraction notes, Weekly planning, don't miss twice, estimate vs actual, best focus hours, job-switch countdown, Close the day.
12. Motion and polish: the full motion set in section 5, empty states, skeletons, offline view of today, imports from my old apps, Lighthouse accessibility and best practices of 90 or more.

## 11. Done means (every phase)
- Frontend: npm run build, npm run lint and the tests pass. API: ruff, mypy and pytest pass.
- Works at 390px and 1440px wide, in light and dark.
- No secrets in the repo; .env.example files list every variable.
- README and docs/DECISIONS.md updated.
