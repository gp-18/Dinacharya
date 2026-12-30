"""Planning nudges (SPEC 9): each goes out only when there's something to act on.

- Time blocks: when a focus block starts (tap opens focus on its task), 10 minutes before others.
- Plan my day: an hour after wake-up, if today isn't planned yet.
- Midday: at 1 pm, if today's top three aren't all done ("1 of 3 done · next: ...").
- Streak at risk: at 8 pm, for streaks of 7+ days still open today.
- Weekly planning: Saturday at 6 pm (weeks start on Sunday), if next week isn't locked in.
"""

from datetime import date, datetime, time, timedelta

from sqlalchemy import or_, select

from app.blocks.models import TimeBlockRow
from app.habits.service import HabitService, rule_of_view
from app.planning.models import DayPlanRow, WeeklyPlanRow
from app.progress.service import report_window
from app.reminders.brief import wake_time
from app.reminders.policy import clock
from app.reminders.registry import Due, Tick, reminder_source
from app.todos.models import TodoRow

BLOCK_LEAD_MIN = 10
PLAN_AFTER_WAKE = timedelta(hours=1)
MIDDAY = time(13, 0)
STREAK_CHECK = time(20, 0)
STREAK_AT_RISK = 7  # days
WEEK_PLAN_AT = time(18, 0)


def _days(tick: Tick) -> list[date]:
    return sorted({tick.lo.astimezone(tick.tz).date(), tick.hi.astimezone(tick.tz).date()})


def _at(tick: Tick, day: date, at: time) -> datetime:
    return datetime.combine(day, at, tick.tz)


@reminder_source
async def block_starts(tick: Tick) -> list[Due]:
    """Focus blocks ring when they start (tap to focus), the others 10 minutes before."""
    days = {*_days(tick), (tick.hi + timedelta(minutes=BLOCK_LEAD_MIN)).astimezone(tick.tz).date()}
    rows = await tick.session.scalars(
        select(TimeBlockRow)
        .outerjoin(TodoRow, TodoRow.id == TimeBlockRow.todo_id)
        .where(
            TimeBlockRow.user_id == tick.user_id,
            TimeBlockRow.date.in_(days),
            TodoRow.done_at.is_(None),
            TodoRow.dismissed_at.is_(None),
            # Not for a to-do that has moved to another day since.
            or_(TodoRow.id.is_(None), TodoRow.date == TimeBlockRow.date),
            # A to-do with a time sends its own reminder.
            TodoRow.time.is_(None),
        )
    )
    out = []
    for block in rows:
        focus = block.kind == "focus"
        due = Due(
            source="block",
            source_id=block.id,
            occurrence=_at(tick, block.date, block.start_time),
            offset=0 if focus else BLOCK_LEAD_MIN,
            title=f"Focus block: {block.title}" if focus else block.title,
            body=f"{clock(block.start_time)} to {clock(block.end_time)}."
            + (" Tap to start the timer." if focus else ""),
            url="/today"
            if not focus
            else f"/focus?todo={block.todo_id}"
            if block.todo_id
            else "/focus",
        )
        if tick.fires(due):
            out.append(due)
    return out


@reminder_source
async def plan_my_day(tick: Tick) -> list[Due]:
    out = []
    for day in _days(tick):
        due = Due(
            source="plan",
            source_id=tick.user_id,
            occurrence=_at(tick, day, wake_time(tick.profile.targets)) + PLAN_AFTER_WAKE,
            offset=0,
            title="Plan your day · 2 minutes",
            body="Pick today's top three and check they fit your free time.",
            url="/plan-day",
        )
        if not tick.fires(due):
            continue
        planned = await tick.session.scalar(
            select(DayPlanRow.id).where(DayPlanRow.user_id == tick.user_id, DayPlanRow.date == day)
        )
        if planned is None:
            out.append(due)
    return out


@reminder_source
async def midday_check(tick: Tick) -> list[Due]:
    out = []
    for day in _days(tick):
        at = _at(tick, day, MIDDAY)
        if not tick.lo < at <= tick.hi:
            continue
        top = await tick.session.scalar(
            select(DayPlanRow.top_three).where(
                DayPlanRow.user_id == tick.user_id, DayPlanRow.date == day
            )
        )
        if not top:
            continue
        rows = (
            await tick.session.execute(
                select(TodoRow.id, TodoRow.title, TodoRow.done_at).where(
                    TodoRow.user_id == tick.user_id,
                    TodoRow.id.in_(top),
                    TodoRow.dismissed_at.is_(None),
                )
            )
        ).all()
        by_id = {r.id: r for r in rows}
        items = [by_id[i] for i in top if i in by_id]
        open_ = [r for r in items if r.done_at is None]
        if not open_:
            continue
        done = len(items) - len(open_)
        out.append(
            Due(
                source="midday",
                source_id=tick.user_id,
                occurrence=at,
                offset=0,
                title=f"{done} of {len(items)} top items done",
                body=f"Next: {open_[0].title}",
                url="/today",
            )
        )
    return out


@reminder_source
async def streaks_at_risk(tick: Tick) -> list[Due]:
    out = []
    for day in _days(tick):
        at = _at(tick, day, STREAK_CHECK)
        if not tick.lo < at <= tick.hi:
            continue
        board = await HabitService(tick.session, tick.user_id, day).board()
        risky = sorted(
            (
                h
                for h in board.habits
                if h.frequency != "weekly_count"
                and h.streak >= STREAK_AT_RISK
                and not h.done_today
                and not h.skipped_today
                and rule_of_view(h).scheduled(day)
            ),
            key=lambda h: -h.streak,
        )
        if not risky:
            continue
        first, rest = risky[0], risky[1:]
        also = ", ".join(f"{h.name} ({h.streak} days)" for h in rest[:3])
        out.append(
            Due(
                source="streak",
                source_id=tick.user_id,
                occurrence=at,
                offset=0,
                title=f"Your {first.streak}-day {first.name} streak ends tonight",
                body=f"Also open: {also}." if also else "A quick one now keeps it going.",
                url="/habits",
                # One habit: Done ticks it. Several: Done would be ambiguous, so no button.
                ref_source="habit" if not rest else None,
                ref_id=first.id if not rest else None,
            )
        )
    return out


@reminder_source
async def week_planning(tick: Tick) -> list[Due]:
    out = []
    for day in _days(tick):
        at = _at(tick, day, WEEK_PLAN_AT)
        if day.isoweekday() != 6 or not tick.lo < at <= tick.hi:
            continue
        next_week = report_window("week", day)[0] + timedelta(days=7)
        locked = await tick.session.scalar(
            select(WeeklyPlanRow.locked_at).where(
                WeeklyPlanRow.user_id == tick.user_id, WeeklyPlanRow.week_start == next_week
            )
        )
        if locked is None:
            out.append(
                Due(
                    source="weekplan",
                    source_id=tick.user_id,
                    occurrence=at,
                    offset=0,
                    title="Plan next week · 20 minutes",
                    body="Look back at this week, set next week's targets, and lock it in.",
                    url="/week-plan",
                )
            )
    return out
