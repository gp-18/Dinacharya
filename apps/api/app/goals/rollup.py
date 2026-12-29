"""How finished weekly goals move the monthly goal they feed (SPEC 3.4).

Worked out when it's read, never stored: unticking a step, reopening a week or
unlinking it takes its part back out, and there is nothing to keep in step.
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.goals.models import GoalLogRow, GoalRow, GoalStepRow
from app.goals.periods import period_end
from app.goals.progress import Counts, compute_progress
from app.goals.units import same_unit
from app.todos.models import TodoRow

ZERO = Decimal(0)
Steps = dict[UUID, list[GoalStepRow]]


@dataclass(slots=True)
class Feed:
    """What a monthly goal gets from its weekly goals."""

    done: int = 0
    linked: int = 0
    empty: int = 0  # the month's weeks after the first linked one that have no goal
    amounts: dict[date, Decimal] = field(default_factory=dict)  # number goals, by day


async def load_work(session: AsyncSession, ids: Sequence[UUID]) -> tuple[dict[UUID, Counts], Steps]:
    """Each goal's own logs, steps and to-dos."""
    logged: dict[UUID, Decimal] = {
        goal_id: total
        for goal_id, total in await session.execute(
            select(GoalLogRow.goal_id, func.sum(GoalLogRow.value))
            .where(GoalLogRow.goal_id.in_(ids))
            .group_by(GoalLogRow.goal_id)
        )
    }
    todos = {
        goal_id: (total, done)
        for goal_id, total, done in await session.execute(
            select(TodoRow.goal_id, func.count(), func.count(TodoRow.done_at))
            .where(TodoRow.goal_id.in_(ids), TodoRow.dismissed_at.is_(None))
            .group_by(TodoRow.goal_id)
        )
    }
    steps: Steps = defaultdict(list)
    for step in await session.scalars(
        select(GoalStepRow)
        .where(GoalStepRow.goal_id.in_(ids))
        .order_by(GoalStepRow.sort_order, GoalStepRow.created_at)
    ):
        steps[step.goal_id].append(step)
    counts = {}
    for goal_id in ids:
        todos_total, todos_done = todos.get(goal_id, (0, 0))
        counts[goal_id] = Counts(
            logged=logged.get(goal_id) or ZERO,
            steps_done=sum(1 for s in steps[goal_id] if s.done_at),
            steps_total=len(steps[goal_id]),
            todos_done=todos_done,
            todos_total=todos_total,
        )
    return counts, steps


async def weekly_feeds(
    session: AsyncSession, user_id: UUID, goals: Iterable[GoalRow]
) -> dict[UUID, Feed]:
    """What each monthly goal gets from the weekly goals that feed it."""
    # A goal on "I'll set it" is moved by hand only.
    months = {g.id: g for g in goals if g.period == "month" and g.progress_mode != "manual"}
    if not months:
        return {}
    linked: dict[UUID, list[GoalRow]] = defaultdict(list)
    for week in await session.scalars(
        select(GoalRow).where(
            GoalRow.user_id == user_id, GoalRow.parent_id.in_(months), GoalRow.period == "week"
        )
    ):
        linked[week.parent_id].append(week)  # type: ignore[index]
    if not linked:
        return {}
    counts, _ = await load_work(session, [w.id for weeks in linked.values() for w in weeks])

    feeds: dict[UUID, Feed] = {}
    sources: dict[UUID, list[UUID]] = {}
    for month_id, weeks in linked.items():
        month = months[month_id]
        kept = [w for w in weeks if w.status != "dropped"]
        finished = [w for w in kept if _finished(w, counts[w.id])]
        if month.progress_mode == "target":
            sources[month_id] = [
                w.id
                for w in finished
                if w.progress_mode == "target" and same_unit(w.unit, month.unit)
            ]
        elif kept:
            feeds[month_id] = Feed(
                done=len(finished),
                linked=len(kept),
                empty=empty_weeks(
                    month.period_start,
                    first=min(w.period_start for w in kept),
                    taken={w.period_start for w in weeks},
                ),
            )
    for month_id, amounts in (await _amounts(session, sources)).items():
        feeds[month_id] = Feed(amounts=amounts)
    return feeds


def empty_weeks(month_start: date, *, first: date, taken: set[date]) -> int:
    """The month's weeks after `first` with no goal of their own.

    They count as still to do, so finishing the first of four weeks reads 1 / 4
    and not 100%. A week belongs to the month its Thursday is in (the ISO rule).
    """
    end = period_end("month", month_start)
    count = 0
    week = first + timedelta(days=7)
    while week + timedelta(days=3) <= end:
        count += week not in taken
        week += timedelta(days=7)
    return count


def extra_amount(from_weeks: Decimal, own_shares: Decimal) -> Decimal:
    """What a day's weekly work adds to the month.

    Both goals may have made a to-do for the same work that day, so the month's
    own ticked shares are taken off. A correction (negative) always counts.
    """
    return from_weeks - min(own_shares, max(from_weeks, ZERO))


def _finished(week: GoalRow, counts: Counts) -> bool:
    progress = compute_progress(
        mode=week.progress_mode,
        status=week.status,
        manual_progress=week.manual_progress,
        target_value=week.target_value,
        counts=counts,
    )
    return progress.percent >= 100


async def _amounts(
    session: AsyncSession, sources: dict[UUID, list[UUID]]
) -> dict[UUID, dict[date, Decimal]]:
    """For each monthly goal, what its finished weeks add on each day."""
    month_of = {week_id: month_id for month_id, ids in sources.items() for week_id in ids}
    if not month_of:
        return {}
    from_weeks: dict[tuple[UUID, date], Decimal] = defaultdict(lambda: ZERO)
    own_shares: dict[tuple[UUID, date], Decimal] = defaultdict(lambda: ZERO)
    for goal_id, day, source, value in await session.execute(
        select(GoalLogRow.goal_id, GoalLogRow.date, GoalLogRow.source, func.sum(GoalLogRow.value))
        .where(GoalLogRow.goal_id.in_([*month_of, *set(month_of.values())]))
        .group_by(GoalLogRow.goal_id, GoalLogRow.date, GoalLogRow.source)
    ):
        if goal_id in month_of:
            from_weeks[month_of[goal_id], day] += value
        elif source == "task":
            own_shares[goal_id, day] += value
    out: dict[UUID, dict[date, Decimal]] = defaultdict(dict)
    for (month_id, day), value in from_weeks.items():
        if extra := extra_amount(value, own_shares[month_id, day]):
            out[month_id][day] = extra
    return out
