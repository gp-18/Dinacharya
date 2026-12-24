"""Habits in other areas: reminders, Progress, quick add ("Gym every Mon Wed Fri 7am")."""

from datetime import date, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select

from app.habits import stats
from app.habits.models import HabitLogRow, HabitRow, HabitSkipRow
from app.habits.service import rule_of
from app.progress.maths import percent
from app.progress.registry import Window, area_source
from app.progress.schemas import AreaRow
from app.quick_add.savers import SaveContext, saver
from app.quick_add.schemas import QuickAddPreview
from app.reminders.registry import Due, Tick, reminder_source

HABIT_LEAD_MIN = 10  # like a timed to-do, a habit pings 10 minutes before its time


@reminder_source
async def habit_reminders(tick: Tick) -> list[Due]:
    lead = timedelta(minutes=HABIT_LEAD_MIN)
    # A 00:05 habit fires at 23:55 the day before, so look at both days the window touches.
    days = sorted(
        {(tick.lo + lead).astimezone(tick.tz).date(), (tick.hi + lead).astimezone(tick.tz).date()}
    )
    rows = (
        await tick.session.scalars(
            select(HabitRow).where(
                HabitRow.user_id == tick.user_id,
                HabitRow.archived.is_(False),
                HabitRow.remind_at.is_not(None),
            )
        )
    ).all()
    if not rows:
        return []
    counts = {
        (habit_id, day): n
        for habit_id, day, n in (
            await tick.session.execute(
                select(HabitLogRow.habit_id, HabitLogRow.log_date, HabitLogRow.count).where(
                    HabitLogRow.user_id == tick.user_id, HabitLogRow.log_date.in_(days)
                )
            )
        ).all()
    }
    skipped = set(
        (
            await tick.session.execute(
                select(HabitSkipRow.habit_id, HabitSkipRow.day).where(
                    HabitSkipRow.user_id == tick.user_id, HabitSkipRow.day.in_(days)
                )
            )
        ).all()
    )
    out = []
    for row in rows:
        assert row.remind_at is not None  # noqa: S101  (filtered above)
        for day in days:
            if (
                not rule_of(row).scheduled(day)
                or counts.get((row.id, day), 0) >= row.target_count
                or (row.id, day) in skipped
            ):
                continue
            due = Due(
                source="habit",
                source_id=row.id,
                occurrence=datetime.combine(day, row.remind_at, tick.tz),
                offset=HABIT_LEAD_MIN,
                title=row.name,
                body=f"In {HABIT_LEAD_MIN} min, at {row.remind_at:%H:%M}. Keep the streak going.",
                url="/habits",
            )
            if tick.fires(due):
                out.append(due)
    return out


@area_source
async def habits_area(w: Window) -> list[AreaRow]:
    rows = (
        await w.session.scalars(
            select(HabitRow).where(HabitRow.user_id == w.user_id, HabitRow.archived.is_(False))
        )
    ).all()
    if not rows:
        return []
    upto = min(w.end, w.today)
    planned = sum(stats.planned_between(rule_of(r), w.start, w.end) for r in rows)
    targets = {r.id: r.target_count for r in rows}
    logs = await w.session.execute(
        select(HabitLogRow.habit_id, func.count())
        .where(
            HabitLogRow.user_id == w.user_id,
            HabitLogRow.habit_id.in_(targets),
            HabitLogRow.log_date >= w.start,
            HabitLogRow.log_date <= upto,
            HabitLogRow.count
            >= select(HabitRow.target_count)
            .where(HabitRow.id == HabitLogRow.habit_id)
            .scalar_subquery(),
        )
        .group_by(HabitLogRow.habit_id)
    )
    done = sum(n for _, n in logs)
    planned -= await _skipped_in(w, {r.id: r for r in rows}, upto)
    return [
        AreaRow(
            key="habits",
            label="Habits",
            unit="check-ins",
            done=done,
            planned=planned,
            percent=percent(done, planned),
        )
    ]


async def _skipped_in(w: Window, habits: dict[UUID, HabitRow], upto: date) -> int:
    """Planned days off in the window that weren't done anyway: not asked for."""
    skips = (
        await w.session.execute(
            select(HabitSkipRow.habit_id, HabitSkipRow.day).where(
                HabitSkipRow.user_id == w.user_id,
                HabitSkipRow.habit_id.in_(habits),
                HabitSkipRow.day >= w.start,
                HabitSkipRow.day <= w.end,
            )
        )
    ).all()
    if not skips:
        return 0
    made = set(
        (
            await w.session.execute(
                select(HabitLogRow.habit_id, HabitLogRow.log_date).where(
                    HabitLogRow.user_id == w.user_id,
                    HabitLogRow.habit_id.in_(habits),
                    HabitLogRow.log_date >= w.start,
                    HabitLogRow.log_date <= upto,
                )
            )
        ).all()
    )
    return sum(
        1
        for habit_id, day in skips
        if habits[habit_id].frequency != "weekly_count"
        and rule_of(habits[habit_id]).scheduled(day)
        and (habit_id, day) not in made
    )


@saver("habit")
async def save_habit(ctx: SaveContext, p: QuickAddPreview) -> UUID | None:
    weekly = bool(p.weekdays) and len(p.weekdays) < 7
    row = HabitRow(
        user_id=ctx.user_id,
        name=p.title[:80] or "New habit",
        frequency="weekdays" if weekly else "daily",
        weekdays=sorted(p.weekdays) if weekly else [],
        remind_at=p.time,
        start_date=ctx.today,
        sort_order=await ctx.session.scalar(
            select(func.count()).where(HabitRow.user_id == ctx.user_id)
        )
        or 0,
    )
    ctx.session.add(row)
    await ctx.session.flush()
    return row.id
