# Design reference

These are the approved mockups for Dinacharya. Match them closely in layout, spacing, colours, type and motion. The data in them is sample data.

## screenshots/
Rendered images of every page. Start here to see what each page should look like.

| File | Pages |
| --- | --- |
| 00-canvas-overview.png | All pages at a glance |
| 01-today.png | Today (top and bottom halves) |
| 02-calendar-and-side-menu.png | Calendar, side menu |
| 03-plans-and-health.png | Plans and goals (incl. goal breakdown), Health and self-care |
| 04-money-and-family.png | Money (accounts, income/expense/transfer), Family |
| 05-library-and-journal.png | Library, Journal (template, past entries, weekly mood) |
| 06-progress-and-prep.png | Progress (planned vs achieved, estimate vs actual, best hours), Interview prep |
| 07-habits-and-notes.png | Habits, Notes |
| 08-plan-my-day-and-focus-mode.png | Plan my day ritual, Focus mode |
| 09-weekly-planning-and-inbox.png | Sunday weekly planning, Inbox |
| 10-phone-today-and-focus.png, 11-phone-money.png | Phone layouts |

Some screenshots were taken before the last small tweaks; where a screenshot and an HTML file disagree, the HTML file wins.

## mockups/
The HTML source of each mockup. Open them as text for exact values (colours, sizes, spacing, SVG drawings such as the paper-art hero, mountain, jars and postcards, and the CSS animations). They're written in a design-tool template format:

- `{{name}}` holes are filled from the `renderVals()` function in the `<script type="text/x-dc">` block at the bottom of each file. That function also holds the sample data and the interaction logic (timers, confetti, steppers, tabs).
- `<sc-for list="{{items}}" as="item">` repeats its children; `<sc-if value="{{cond}}">` shows them conditionally.
- `<dc-import name="Sidebar" ...>` embeds `Sidebar.html`.
- Styles are inline plus a small `<style>` block inside `<helmet>`; those blocks contain the shared motion CSS (rise, card lift, grow, pop, burst, spark, hop, breathe).

They won't run directly in a browser. Use them as a precise reference and rebuild each page as React components with the project's design tokens.

| File | Page |
| --- | --- |
| Main.html | Today |
| Sidebar.html | Side menu (shared) |
| Inbox.html, Calendar.html, Plans.html, Progress.html, Prep.html, Habits.html, Health.html, Money.html, Notes.html, Journal.html, Family.html, Library.html | The other pages |
| PlanDay.html, FocusMode.html, WeeklyPlan.html | Rituals |
| PhoneToday.html, PhoneFocus.html, PhoneMoney.html | Phone layouts |
