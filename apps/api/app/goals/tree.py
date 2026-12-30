"""The goals tree on Plans (SPEC 3.4): a month, its weeks, and how full each day is."""

from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select

from app.goals.models import GoalLogRow, GoalRow, GoalTargetRow
from app.goals.periods import days, month_weeks, plan_month
from app.goals.rollup import weekly_feeds
from app.goals.schemas import Goal, MonthAmount, MonthDay, MonthPlan, MonthWeek
from app.goals.service import GoalService
from app.todos.models import TodoRow
from app.todos.service import planned_work

ZERO = Decimal(0)
ByDay = dict[UUID, dict[date, Decimal]]


async def month_plan(service: GoalService, month: date | None) -> MonthPlan:
    month = month.replace(day=1) if month else plan_month(service.today)
    weeks = month_weeks(month)
    start, end = weeks[0][0], weeks[-1][1]
    goals = await service.in_range(start, end)
    numbers = [
        g
        for g in goals
        if g.period == "month" and g.progress_mode == "target" and g.status != "dropped"
    ]
    targets, done = await _amounts(service, numbers, start, end)
    offered, picked, ticked = await _work(service, start, end)

    def total(by_day: ByDay, goal: Goal, first: date, last: date) -> Decimal:
        return sum((v for d, v in by_day[goal.id].items() if first <= d <= last), ZERO)

    return MonthPlan(
        month=month,
        start=start,
        end=end,
        goals=goals,
        weeks=[
            MonthWeek(
                start=first,
                end=last,
                amounts=[
                    MonthAmount(
                        goal_id=g.id,
                        target=total(targets, g, first, last),
                        done=total(done, g, first, last),
                    )
                    for g in numbers
                ],
                days=[
                    MonthDay(date=d, offered=offered[d], picked=picked[d], done=ticked[d])
                    for d in days(first, last)
                ],
            )
            for first, last in weeks
        ],
    )


async def _amounts(
    service: GoalService, goals: list[Goal], start: date, end: date
) -> tuple[ByDay, ByDay]:
    """Each number goal's target and done amount, by day."""
    targets: ByDay = defaultdict(dict)
    done: ByDay = defaultdict(lambda: defaultdict(lambda: ZERO))
    if not goals:
        return targets, done
    ids = [g.id for g in goals]
    for goal_id, day, value in await service.session.execute(
        select(GoalTargetRow.goal_id, GoalTargetRow.date, GoalTargetRow.target_value).where(
            GoalTargetRow.goal_id.in_(ids),
            GoalTargetRow.level == "day",
            GoalTargetRow.date.between(start, end),
        )
    ):
        targets[goal_id][day] = value
    for goal_id, day, value in await service.session.execute(
        select(GoalLogRow.goal_id, GoalLogRow.date, func.sum(GoalLogRow.value))
        .where(GoalLogRow.goal_id.in_(ids), GoalLogRow.date.between(start, end))
        .group_by(GoalLogRow.goal_id, GoalLogRow.date)
    ):
        done[goal_id][day] += value
    rows = (await service.session.scalars(select(GoalRow).where(GoalRow.id.in_(ids)))).all()
    for goal_id, feed in (await weekly_feeds(service.session, service.user_id, rows)).items():
        for day, value in feed.amounts.items():
            done[goal_id][day] += value
    return targets, done


async def _work(
    service: GoalService, start: date, end: date
) -> tuple[Counter[date], Counter[date], Counter[date]]:
    """By day: goal work on offer, goal to-dos, and how many of those are done."""
    today = service.today
    offered: Counter[date] = Counter()
    if end >= today:
        offered.update(
            w.date
            for w in await planned_work(
                service.session, service.user_id, max(start, today), end, today
            )
        )
    picked: Counter[date] = Counter()
    ticked: Counter[date] = Counter()
    for day, total, done in await service.session.execute(
        select(TodoRow.date, func.count(), func.count(TodoRow.done_at))
        .where(
            TodoRow.user_id == service.user_id,
            TodoRow.goal_id.is_not(None),
            TodoRow.date.between(start, end),
            TodoRow.dismissed_at.is_(None),
        )
        .group_by(TodoRow.date)
    ):
        picked[day], ticked[day] = total, done
    return offered, picked, ticked
