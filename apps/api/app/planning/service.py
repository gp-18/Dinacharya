"""The productivity system (SPEC 3.14): Plan my day, insights, Close the day, weekly planning."""

from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta
from decimal import ROUND_CEILING, Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.blocks.models import TimeBlockRow
from app.calendar.sources import collect as calendar_items
from app.core.errors import invalid
from app.core.times import minutes_of, time_of
from app.goals.models import GoalLogRow, GoalRow, GoalTargetRow
from app.goals.periods import overlaps, span, weekday_dates
from app.goals.plan import PlanService
from app.goals.rollup import weekly_feeds
from app.habits.service import HabitService, rule_of_view
from app.habits.stats import planned_between
from app.inbox.models import InboxItemRow
from app.inbox.service import InboxService
from app.journal.models import JournalEntryRow
from app.journal.mood import word
from app.planning import maths
from app.planning.models import DayPlanRow, WeeklyPlanRow
from app.planning.schemas import (
    Candidate,
    CloseDay,
    CloseDayResult,
    CloseDaySave,
    DayPlanDraft,
    DayPlanResult,
    DayPlanSave,
    EstimateArea,
    FirstBlock,
    HourBar,
    Insights,
    OpenTodo,
    PlacedBlock,
    WeekCarry,
    WeekCarryResult,
    WeekHabit,
    WeekPlanDraft,
    WeekPlanSave,
    WeekReview,
    WeekTarget,
)
from app.pomodoro.models import PomodoroSessionRow
from app.profiles.schemas import Profile
from app.progress.registry import Window
from app.progress.service import build_report, report_window
from app.todos.models import TodoRow
from app.todos.schemas import PlannedCreate, PlannedTodo, Todo, TodoCreate
from app.todos.service import TodoService

OWN_AREA = "Your own"
DEFAULT_TODO_MINUTES = 30
DEFAULT_INBOX_MINUTES = 15
HABIT_MINUTES = 10
INSIGHT_DAYS = 28
CARRY_BACK_DAYS = 21  # open to-dos this much older than the reviewed week still show
SOURCE_LABEL = {
    "typed": "typed",
    "quick_add": "quick add",
    "telegram": "Telegram",
    "focus_note": "focus notes",
}


def _chain_meta(todo: Todo | PlannedTodo) -> str:
    """The goal chain under a to-do (up to two levels), without repeating its own title."""
    chain = [g.title for g in todo.chain if g.title != todo.title][:2]
    if chain:
        return " → ".join(reversed(chain))
    own = isinstance(todo, Todo) and todo.source == "own"
    return "Your own" if own else "From your goals"


class PlanningService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, profile: Profile) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.profile = profile
        self.tz = ZoneInfo(profile.timezone)
        self.todos = TodoService(session, user_id, today)

    # ---------- shared ----------

    async def _root_titles(self) -> dict[UUID, str]:
        """Each goal's top-level goal title: the "area" for estimates."""
        rows = (
            await self.session.execute(
                select(GoalRow.id, GoalRow.parent_id, GoalRow.title).where(
                    GoalRow.user_id == self.user_id
                )
            )
        ).all()
        parent = {gid: pid for gid, pid, _ in rows}
        title = {gid: t for gid, _, t in rows}

        def root(gid: UUID) -> str:
            seen = 0
            while parent.get(gid) and parent[gid] in title and seen < 5:
                gid, seen = parent[gid], seen + 1  # type: ignore[assignment]
            return title[gid]

        return {gid: root(gid) for gid in title}

    async def _estimate_areas(self, start: date, end: date) -> list[EstimateArea]:
        roots = await self._root_titles()
        rows = await self.session.execute(
            select(TodoRow.goal_id, TodoRow.est_minutes, TodoRow.actual_minutes).where(
                TodoRow.user_id == self.user_id,
                TodoRow.date >= start,
                TodoRow.date <= end,
                TodoRow.done_at.is_not(None),
                TodoRow.est_minutes.is_not(None),
                TodoRow.actual_minutes > 0,
            )
        )
        sums: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
        for goal_id, est, act in rows:
            area = roots.get(goal_id, OWN_AREA) if goal_id else OWN_AREA
            sums[area][0] += est or 0
            sums[area][1] += act
            sums[area][2] += 1
        return sorted(
            (
                EstimateArea(
                    area=area,
                    estimate=est,
                    actual=act,
                    diff_percent=round((act - est) * 100 / est) if est else 0,
                    samples=n,
                    scale=maths.scale(est, act, n),
                )
                for area, (est, act, n) in sums.items()
            ),
            key=lambda a: -a.samples,
        )

    async def _focus_by_hour(self) -> dict[int, int]:
        since = datetime.combine(self.today - timedelta(days=INSIGHT_DAYS), time(), self.tz)
        rows = await self.session.scalars(
            select(PomodoroSessionRow).where(
                PomodoroSessionRow.user_id == self.user_id,
                PomodoroSessionRow.kind == "focus",
                PomodoroSessionRow.completed.is_(True),
                PomodoroSessionRow.started_at >= since,
            )
        )
        hours: dict[int, int] = defaultdict(int)
        for s in rows:
            hours[s.started_at.astimezone(self.tz).hour] += s.minutes
        return hours

    async def insights(self) -> Insights:
        end = self.today
        start = end - timedelta(days=INSIGHT_DAYS - 1)
        areas = await self._estimate_areas(start, end)
        before = await self._estimate_areas(
            start - timedelta(days=INSIGHT_DAYS), start - timedelta(days=1)
        )
        hours = await self._focus_by_hour()
        return Insights(
            estimates=areas,
            accuracy=maths.accuracy((a.estimate, a.actual) for a in areas),
            accuracy_before=maths.accuracy((a.estimate, a.actual) for a in before),
            hours=[HourBar(hour=h, minutes=hours.get(h, 0)) for h in range(5, 24)],
            best_start_hour=maths.best_window(hours),
            best_hours_on=self.profile.best_hours_on,
        )

    async def _busy(self, day: date) -> list[maths.Span]:
        """Timed calendar items (time blocks, timed to-dos, events) as busy spans."""
        spans: list[maths.Span] = []
        for item in await calendar_items(self.session, self.user_id, day, day):
            if item.time is None or item.done:
                continue
            a = minutes_of(item.time)
            b = minutes_of(item.end_time) if item.end_time else a + DEFAULT_TODO_MINUTES
            spans.append((a, max(b, a + 5)))
        return spans

    def _start_minute(self, day: date) -> int:
        if day != self.today:
            return maths.DAY_START
        now = datetime.now(self.tz)
        return max(maths.DAY_START, maths.round_up(now.hour * 60 + now.minute, 15))

    # ---------- Plan my day ----------

    async def day_draft(self, day: date) -> DayPlanDraft:
        if day < self.today:
            raise invalid("Plan today or a day ahead")
        listed = await self.todos.day(day)
        todos = [t for t in listed.items if not t.done]
        inbox = await InboxService(self.session, self.user_id).unsorted()
        plan = await self._day_plan(day)
        starred = (
            {str(i) for i in plan.top_three} if plan else {str(t.id) for t in todos if t.pinned}
        )
        roots = await self._root_titles()
        scales = {
            a.area: a.scale
            for a in await self._estimate_areas(
                self.today - timedelta(days=INSIGHT_DAYS - 1), self.today
            )
        }

        def area_of(t: Todo | PlannedTodo) -> str:
            goal_id = t.goal_id if isinstance(t, Todo) else t.chain[0].id if t.chain else None
            return roots.get(goal_id, OWN_AREA) if goal_id else OWN_AREA

        def todo_minutes(t: Todo) -> int:
            return maths.round_up(
                (t.est_minutes or DEFAULT_TODO_MINUTES) * scales.get(area_of(t), 1.0)
            )

        candidates = [
            Candidate(
                key=f"todo:{t.id}",
                picked=True,
                kind=t.source,
                title=t.title,
                meta=_chain_meta(t),
                minutes=todo_minutes(t),
                area=area_of(t),
                scale=scales.get(area_of(t), 1.0),
                hard=t.source == "goal",
                dont_miss_twice=t.dont_miss_twice,
                starred=str(t.id) in starred,
                fixed_time=t.time,
            )
            for t in todos
        ]
        candidates += [
            Candidate(
                key=f"planned:{w.kind}:{w.id}",
                picked=False,
                kind="goal",
                title=w.title,
                meta=_chain_meta(w),
                minutes=maths.round_up(DEFAULT_TODO_MINUTES * scales.get(area_of(w), 1.0)),
                area=area_of(w),
                scale=scales.get(area_of(w), 1.0),
                hard=True,
                dont_miss_twice=w.dont_miss_twice,
                starred=False,
                fixed_time=None,
            )
            for w in listed.planned
        ]
        candidates += [
            Candidate(
                key=f"inbox:{i.id}",
                picked=False,
                kind="inbox",
                title=i.text[:300],
                meta=f"Inbox · from {SOURCE_LABEL.get(i.source, i.source)}",
                minutes=DEFAULT_INBOX_MINUTES,
                hard=False,
                dont_miss_twice=False,
                starred=False,
                fixed_time=None,
            )
            for i in inbox[:30]
        ]
        free = maths.total(maths.free_slots(await self._busy(day), self._start_minute(day)))
        habits = 0
        if day == self.today:
            board = await HabitService(self.session, self.user_id, self.today).board()
            habits = max(0, board.due_today - board.done_today) * HABIT_MINUTES
        best = maths.best_window(await self._focus_by_hour())
        return DayPlanDraft(
            date=day,
            candidates=candidates,
            free_minutes=free,
            capacity_minutes=round(free * self.profile.focus_capacity_ratio),
            habits_minutes=habits,
            ratio=self.profile.focus_capacity_ratio,
            best_start_hour=best,
            best_hours_on=self.profile.best_hours_on,
            planned_at=plan.planned_at if plan else None,
        )

    async def _day_plan(self, day: date) -> DayPlanRow | None:
        return await self.session.scalar(
            select(DayPlanRow).where(DayPlanRow.user_id == self.user_id, DayPlanRow.date == day)
        )

    async def save_day(self, day: date, data: DayPlanSave) -> DayPlanResult:
        draft = await self.day_draft(day)
        by_key = {c.key: c for c in draft.candidates}
        unknown = [k for k in [*data.top_three, *data.keep] if k not in by_key]
        if unknown:
            raise invalid("Some items are no longer on today's list; reload and try again")
        keep = list(dict.fromkeys([*data.top_three, *data.keep]))

        # Starred or kept goal work and inbox items become the day's to-dos.
        todo_ids: dict[str, UUID] = {}
        inbox = InboxService(self.session, self.user_id)
        for key in keep:
            c = by_key[key]
            if c.kind == "inbox":
                todo = await self.todos.create(
                    TodoCreate(title=c.title, date=day, est_minutes=c.minutes)
                )
                await inbox.mark_sorted(UUID(key.split(":", 1)[1]), "today")
                todo_ids[key] = todo.id
            elif not c.picked:
                _, kind, work_id = key.split(":", 2)
                todo = await self.todos.make_planned(
                    PlannedCreate.model_validate({"kind": kind, "id": work_id})
                )
                todo_ids[key] = todo.id
            else:
                todo_ids[key] = UUID(key.split(":", 1)[1])

        # Unkept to-dos move to tomorrow.
        moved = 0
        for c in draft.candidates:
            if c.picked and c.key not in keep:
                await self._move(UUID(c.key.split(":", 1)[1]), day + timedelta(days=1))
                moved += 1

        rows = {
            r.id: r
            for r in await self.session.scalars(
                select(TodoRow).where(TodoRow.id.in_(todo_ids.values()))
            )
        }
        top = [todo_ids[k] for k in data.top_three]
        for todo_id, row in rows.items():
            row.pinned = todo_id in top

        placed: list[PlacedBlock] = []
        unplaced: list[str] = []
        if data.place:
            placed, unplaced = await self._place(
                day, [k for k in keep if not by_key[k].fixed_time], by_key, todo_ids
            )

        planned = sum(by_key[k].minutes for k in keep) + draft.habits_minutes
        await self.session.execute(
            insert(DayPlanRow)
            .values(
                user_id=self.user_id,
                date=day,
                top_three=top,
                planned_minutes=min(planned, 32_000),
                capacity_minutes=draft.capacity_minutes,
                planned_at=datetime.now(UTC),
            )
            .on_conflict_do_update(
                constraint="day_plan_once",
                set_={
                    "top_three": top,
                    "planned_minutes": min(planned, 32_000),
                    "capacity_minutes": draft.capacity_minutes,
                    "planned_at": datetime.now(UTC),
                },
            )
        )
        await self.session.flush()
        return DayPlanResult(placed=placed, unplaced=unplaced, moved=moved)

    async def _place(
        self, day: date, keys: list[str], by_key: dict[str, Candidate], todo_ids: dict[str, UUID]
    ) -> tuple[list[PlacedBlock], list[str]]:
        """Put kept to-dos without a time or a block into today's free time. Kept to-dos
        that already have a block (from an earlier plan) come back as they are."""
        blocks = {
            b.todo_id: b
            for b in await self.session.scalars(
                select(TimeBlockRow).where(
                    TimeBlockRow.user_id == self.user_id,
                    TimeBlockRow.date == day,
                    TimeBlockRow.todo_id.is_not(None),
                )
            )
        }
        out = [
            PlacedBlock(
                todo_id=b.todo_id,
                title=by_key[k].title,
                start_time=b.start_time,
                end_time=b.end_time,
                hard=by_key[k].hard,
            )
            for k in keys
            if (b := blocks.get(todo_ids[k])) is not None and b.todo_id is not None
        ]
        keys = [k for k in keys if todo_ids[k] not in blocks]
        tasks = [maths.Task(k, by_key[k].minutes, by_key[k].hard) for k in keys]
        best_hour = (
            maths.best_window(await self._focus_by_hour()) if self.profile.best_hours_on else None
        )
        best = (
            (best_hour * 60, (best_hour + maths.BEST_WIDTH) * 60) if best_hour is not None else None
        )
        slots = maths.free_slots(await self._busy(day), self._start_minute(day))
        done, left = maths.place(tasks, slots, best)
        for p in done:
            c = by_key[p.key]
            self.session.add(
                TimeBlockRow(
                    user_id=self.user_id,
                    date=day,
                    start_time=time_of(p.start),
                    end_time=time_of(p.end),
                    title=c.title[:300],
                    kind="focus" if c.hard else "other",
                    todo_id=todo_ids[p.key],
                )
            )
            out.append(
                PlacedBlock(
                    todo_id=todo_ids[p.key],
                    title=c.title,
                    start_time=time_of(p.start),
                    end_time=time_of(p.end),
                    hard=c.hard,
                )
            )
        out.sort(key=lambda b: b.start_time)
        return out, [by_key[k].title for k in left]

    async def _move(self, todo_id: UUID, to: date) -> None:
        row = await self.session.scalar(
            select(TodoRow).where(TodoRow.id == todo_id, TodoRow.user_id == self.user_id)
        )
        if row is None or row.done_at or row.date == to:
            return
        row.moved_from_date = row.date
        if to > row.date:
            row.times_moved = (row.times_moved or 0) + 1
        row.date = to
        row.pinned = False

    # ---------- Close the day ----------

    async def close_draft(self, day: date) -> CloseDay:
        unfinished = [t for t in (await self.todos.day(day)).items if not t.done]
        inbox_count = await self.session.scalar(
            select(func.count()).where(
                InboxItemRow.user_id == self.user_id, InboxItemRow.sorted_to.is_(None)
            )
        )
        written = await self.session.scalar(
            select(func.count()).where(
                JournalEntryRow.user_id == self.user_id, JournalEntryRow.entry_date == day
            )
        )
        tomorrow = day + timedelta(days=1)
        timed = [
            i
            for i in await calendar_items(self.session, self.user_id, tomorrow, tomorrow)
            if i.time is not None
        ]
        first = min(timed, key=lambda i: i.time or time.max, default=None)
        return CloseDay(
            date=day,
            unfinished=unfinished,
            inbox_count=inbox_count or 0,
            journal_written=bool(written),
            tomorrow_first=FirstBlock(title=first.title, time=first.time)
            if first and first.time
            else None,
        )

    async def close(self, day: date, data: CloseDaySave) -> CloseDayResult:
        if day > self.today:
            raise invalid("You can only close today or an earlier day")
        open_ids = {t.id for t in (await self.todos.day(day)).items if not t.done}
        moved = 0
        for todo_id in data.move:
            if todo_id in open_ids:
                await self._move(
                    todo_id, max(day + timedelta(days=1), self.today + timedelta(days=1))
                )
                moved += 1
        await self.session.flush()
        return CloseDayResult(moved=moved)

    # ---------- weekly planning ----------

    def default_week(self) -> date:
        """The week to plan: this week, or next week from Saturday, its last day."""
        start = report_window("week", self.today)[0]
        return start + timedelta(days=7) if self.today.isoweekday() == 6 else start

    async def week_draft(self, week_start: date) -> WeekPlanDraft:
        start, end = report_window("week", week_start)
        if end < self.today:
            raise invalid("That week is over")
        plan = await self._week_plan(start)
        last = await self._week_plan(start - timedelta(days=7))
        return WeekPlanDraft(
            week_start=start,
            week_end=end,
            review=await self._review(start - timedelta(days=7), last),
            targets=await self._targets(start, end),
            days_off=plan.days_off if plan else [],
            lesson=plan.lesson if plan else "",
            locked_at=plan.locked_at if plan else None,
        )

    async def _week_plan(self, start: date) -> WeeklyPlanRow | None:
        return await self.session.scalar(
            select(WeeklyPlanRow).where(
                WeeklyPlanRow.user_id == self.user_id, WeeklyPlanRow.week_start == start
            )
        )

    async def _review(self, start: date, plan: WeeklyPlanRow | None) -> WeekReview:
        end = start + timedelta(days=6)
        report = await build_report(
            Window(self.session, self.user_id, start, end, self.today, self.tz),
            "week",
            datetime.now(UTC),
        )
        journal = (
            await self.session.execute(
                select(JournalEntryRow.entry_date, JournalEntryRow.mood, JournalEntryRow.good)
                .where(
                    JournalEntryRow.user_id == self.user_id,
                    JournalEntryRow.entry_date >= start,
                    JournalEntryRow.entry_date <= end,
                )
                .order_by(JournalEntryRow.entry_date.desc())
            )
        ).all()
        moods = [m for _, m, _ in journal if m]
        mood = round(sum(moods) / len(moods), 1) if moods else None
        areas = await self._estimate_areas(start, end)
        return WeekReview(
            start=start,
            end=end,
            achievement=report.achievement,
            focus_done_minutes=report.focus_done_minutes,
            focus_planned_minutes=report.focus_planned_minutes,
            mood=mood,
            mood_word=word(mood),
            accuracy=maths.accuracy((a.estimate, a.actual) for a in areas),
            wins=[g.strip().splitlines()[0][:140] for _, _, g in journal if g.strip()][:3],
            misses=[
                f"{c.title}: {c.meta}" if c.meta else c.title
                for c in report.commitments
                if c.status == "behind"
            ][:3],
            last_lesson=plan.lesson if plan else "",
            todos_done=report.todos_done,
            todos_total=report.todos_total,
            **await self._week_before(start),
            habits=await self._week_habits(start, end),
            open_todos=[
                OpenTodo(id=t.id, title=t.title, date=t.date, times_moved=t.times_moved)
                for t in await self._open_todos(start, end)
            ],
        )

    async def _week_before(self, start: date) -> dict[str, Any]:
        """The week before's focus and mood, to compare with."""
        before = start - timedelta(days=7)
        sessions = await self.session.scalars(
            select(PomodoroSessionRow).where(
                PomodoroSessionRow.user_id == self.user_id,
                PomodoroSessionRow.kind == "focus",
                PomodoroSessionRow.started_at >= datetime.combine(before, time(), self.tz),
                PomodoroSessionRow.started_at < datetime.combine(start, time(), self.tz),
            )
        )
        mood = await self.session.scalar(
            select(func.avg(JournalEntryRow.mood)).where(
                JournalEntryRow.user_id == self.user_id,
                JournalEntryRow.entry_date >= before,
                JournalEntryRow.entry_date < start,
            )
        )
        return {
            "focus_before_minutes": sum(s.minutes for s in sessions),
            "mood_before": round(float(mood), 1) if mood is not None else None,
        }

    async def _week_habits(self, start: date, end: date) -> list[WeekHabit]:
        """Each habit's week, with the streak as it stood at the week's end."""
        last = min(end, self.today)
        habits = HabitService(self.session, self.user_id, last)
        live = [h for h in (await habits.board()).habits if h.start_date <= last]
        off = await habits.skipped_between([h.id for h in live], start, last)
        out = []
        for h in live:
            done = sum(1 for d in h.week if d.count >= h.target_count)
            planned = planned_between(rule_of_view(h), start, last)
            if h.frequency != "weekly_count":
                planned -= sum(1 for d in off.get(h.id, ()) if rule_of_view(h).scheduled(d))
            if planned > 0 or done:
                out.append(
                    WeekHabit(
                        name=h.name,
                        done=done,
                        planned=max(planned, done),
                        streak=h.streak,
                        streak_unit=h.streak_unit,
                    )
                )
        return sorted(out, key=lambda h: (-h.done / h.planned, -h.streak))

    async def _open_todos(self, start: date, end: date) -> Sequence[TodoRow]:
        return (
            await self.session.scalars(
                select(TodoRow)
                .where(
                    TodoRow.user_id == self.user_id,
                    TodoRow.source == "own",
                    TodoRow.date >= start - timedelta(days=CARRY_BACK_DAYS),
                    TodoRow.date <= end,
                    TodoRow.done_at.is_(None),
                    TodoRow.dismissed_at.is_(None),
                )
                .order_by(TodoRow.times_moved.desc(), TodoRow.date, TodoRow.created_at)
                .limit(100)
            )
        ).all()

    async def carry(self, week_start: date, data: WeekCarry) -> WeekCarryResult:
        """Move the chosen open to-dos into the week, each onto the day with the fewest."""
        start, end = report_window("week", week_start)
        days = [
            d
            for i in range(7)
            if (d := start + timedelta(days=i)) >= self.today
            and d.isoweekday() not in data.days_off
        ]
        if not days:
            raise invalid("No days left in that week to move them to")
        counts = await self.session.execute(
            select(TodoRow.date, func.count())
            .where(
                TodoRow.user_id == self.user_id,
                TodoRow.date >= days[0],
                TodoRow.date <= end,
                TodoRow.done_at.is_(None),
                TodoRow.dismissed_at.is_(None),
            )
            .group_by(TodoRow.date)
        )
        load: dict[date, int] = {day: n for day, n in counts}
        wanted = set(data.ids)
        used = set()
        moved = 0
        for row in await self._open_todos(start - timedelta(days=7), start - timedelta(days=1)):
            if row.id not in wanted:
                continue
            day = min(days, key=lambda d: (load.get(d, 0), d))
            await self._move(row.id, day)
            load[day] = load.get(day, 0) + 1
            used.add(day)
            moved += 1
        await self.session.flush()
        return WeekCarryResult(moved=moved, days=len(used))

    async def _targets(self, start: date, end: date) -> list[WeekTarget]:
        goals = (
            await self.session.scalars(
                select(GoalRow)
                .where(
                    GoalRow.user_id == self.user_id,
                    GoalRow.status == "active",
                    GoalRow.period == "month",
                    GoalRow.progress_mode == "target",
                    GoalRow.target_value > 0,
                    GoalRow.period_start <= end + timedelta(days=3),
                )
                .order_by(GoalRow.period_start, GoalRow.created_at)
            )
        ).all()
        feeds = await weekly_feeds(self.session, self.user_id, goals)
        out: list[WeekTarget] = []
        for g in goals:
            month = span("month", g.period_start)
            if not overlaps(month, (start, end)):
                continue
            done = await self.session.scalar(
                select(func.coalesce(func.sum(GoalLogRow.value), 0)).where(
                    GoalLogRow.goal_id == g.id, GoalLogRow.date < start
                )
            )
            added = feeds[g.id].amounts if g.id in feeds else {}
            done = Decimal(done or 0) + sum(v for d, v in added.items() if d < start)
            remaining = max(Decimal(0), (g.target_value or Decimal(0)) - done)
            weeks_left = (month[1] - start).days // 7 + 1
            current = await self.session.scalar(
                select(func.sum(GoalTargetRow.target_value)).where(
                    GoalTargetRow.goal_id == g.id,
                    GoalTargetRow.level == "day",
                    GoalTargetRow.date.between(start, end),
                )
            )
            suggested = remaining / weeks_left
            out.append(
                WeekTarget(
                    goal_id=g.id,
                    title=g.title,
                    unit=g.unit,
                    goal_week_start=start,
                    goal_week_end=end,
                    remaining=remaining,
                    weeks_left=weeks_left,
                    suggested=suggested.quantize(Decimal(1), rounding=ROUND_CEILING),
                    current=current,
                )
            )
        return out

    async def save_week(self, week_start: date, data: WeekPlanSave) -> WeekPlanDraft:
        draft = await self.week_draft(week_start)
        days_off = sorted({d for d in data.days_off if 1 <= d <= 7})
        if len(days_off) == 7:
            raise invalid("Leave at least one day on")
        by_goal = {t.goal_id: t for t in draft.targets}
        off_dates = weekday_dates(draft.week_start, days_off)
        plans = PlanService(self.session, self.user_id, self.today)
        for target in data.targets:
            t = by_goal.get(target.goal_id)
            if t is None:
                raise invalid("That goal isn't part of this week's plan")
            await plans.set_week(
                t.goal_id, t.goal_week_start, target.value, skip=frozenset(off_dates)
            )
        values = {
            "lesson": data.lesson.strip(),
            "days_off": days_off,
            "locked_at": datetime.now(UTC),
        }
        await self.session.execute(
            insert(WeeklyPlanRow)
            .values(user_id=self.user_id, week_start=draft.week_start, **values)
            .on_conflict_do_update(constraint="weekly_plan_once", set_=values)
        )
        await self.session.flush()
        return await self.week_draft(draft.week_start)
