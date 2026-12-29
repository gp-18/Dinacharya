"""The goal breakdown view (SPEC 3.4): weeks, days, chart, target edits, re-plan, carry."""

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import Depends
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid
from app.goals.breakdown import TargetRow, day_status, spread, week_status, working
from app.goals.models import GoalLogRow, GoalRow, GoalTargetRow
from app.goals.periods import days, month_weeks, period_end, period_start
from app.goals.rollup import weekly_feeds
from app.goals.schemas import (
    Breakdown,
    CarryRequest,
    ChartPoint,
    DayCell,
    Goal,
    GoalCreate,
    TargetEdit,
    WeekCard,
)
from app.goals.service import GoalService
from app.profiles.deps import get_today

ZERO = Decimal(0)


class PlanService(GoalService):
    async def breakdown(self, goal_id: UUID) -> Breakdown:
        row = await self._target_goal(goal_id)
        start, end = row.period_start, period_end(row.period, row.period_start)  # type: ignore[arg-type]
        week_targets, day_targets = await self._targets(row.id)
        done_by_day = await self._done_by_day(row)

        weeks: list[WeekCard] = []
        for week_start, week_end in self._weeks(row):
            cells = [
                DayCell(
                    date=d,
                    target=day_targets.get(d),
                    done=done_by_day.get(d, ZERO),
                    status=day_status(d, self.today, day_targets.get(d), done_by_day.get(d, ZERO)),
                )
                for d in days(week_start, week_end)
            ]
            target = week_targets.get(week_start)
            if target is None:
                target = sum((c.target or ZERO for c in cells), ZERO)
            done = sum((c.done for c in cells), ZERO)
            weeks.append(
                WeekCard(
                    start=week_start,
                    end=week_end,
                    target=target,
                    done=done,
                    status=week_status(week_start, week_end, self.today, target, done),
                    days=cells,
                )
            )

        chart: list[ChartPoint] = []
        planned = actual = ZERO
        for d in days(start, end):
            planned += day_targets.get(d, ZERO)
            actual += done_by_day.get(d, ZERO)
            chart.append(
                ChartPoint(date=d, planned=planned, actual=actual if d <= self.today else None)
            )

        return Breakdown(
            goal_id=row.id,
            title=row.title,
            unit=row.unit,
            period_start=start,
            period_end=end,
            target=row.target_value or ZERO,
            done=sum(done_by_day.values(), ZERO),
            expected=sum((v for d, v in day_targets.items() if d <= self.today), ZERO),
            work_days=list(row.work_days),
            weeks=weeks,
            chart=chart,
        )

    async def edit_target(
        self, goal_id: UUID, data: TargetEdit, skip: frozenset[date] = frozenset()
    ) -> Breakdown:
        """Change one day's target (its week follows) or one week's target.

        A week's new target is re-spread over its working days from today on;
        days already past keep what they had. A past week only records the number.
        `skip` are days off (weekly planning): they get no share of the week.
        """
        row = await self._target_goal(goal_id)
        weeks = dict(self._weeks(row))
        if data.level == "day":
            week_start = next((s for s, e in weeks.items() if s <= data.date <= e), None)
            if week_start is None:
                raise invalid("That day isn't in the goal's period")
            await self._put([TargetRow("day", data.date, data.value)], row.id)
            await self._sum_week(row.id, week_start, weeks[week_start])
        else:
            if data.date not in weeks:
                raise invalid("Pick the first day of one of the goal's weeks")
            week_end = weeks[data.date]
            _, day_targets = await self._targets(row.id)
            fixed = sum((v for d, v in day_targets.items() if data.date <= d < self.today), ZERO)
            open_days = [
                d
                for d in working(days(max(data.date, self.today), week_end), set(row.work_days))
                if d not in skip
            ]
            if open_days:
                # From the first open day on (or today, so a day switched off loses its share).
                await self._replace_days(
                    row.id, min(open_days[0], max(data.date, self.today)), week_end
                )
                await self._put(spread(data.value - fixed, open_days), row.id)
            await self._put([TargetRow("week", data.date, data.value)], row.id)
        await self.session.flush()
        return await self.breakdown(goal_id)

    async def replan(self, goal_id: UUID) -> Breakdown:
        """Spread what's left of the target over the working days from today on."""
        row = await self._target_goal(goal_id)
        end = period_end(row.period, row.period_start)  # type: ignore[arg-type]
        open_days = working(days(max(row.period_start, self.today), end), set(row.work_days))
        if not open_days:
            raise invalid("There are no working days left in this goal's period")
        done_before = sum(
            (v for d, v in (await self._done_by_day(row)).items() if d < open_days[0]), ZERO
        )
        await self._replace_days(row.id, open_days[0], end)
        await self._put(spread((row.target_value or ZERO) - done_before, open_days), row.id)
        for week_start, week_end in self._weeks(row):
            if row.period == "month" and week_end >= open_days[0]:
                await self._sum_week(row.id, week_start, week_end)
        await self.session.flush()
        return await self.breakdown(goal_id)

    async def carry(self, data: CarryRequest) -> list[Goal]:
        """Copy unfinished goals of a period into the next one, with what's left to do.

        A goal whose title already exists in the next period is skipped, so
        carrying twice does nothing.
        """
        start = period_start(data.period, data.period_start)
        next_start = period_end(data.period, start) + timedelta(days=1)
        rows = list(
            await self.session.scalars(
                select(GoalRow).where(
                    GoalRow.user_id == self.user_id,
                    GoalRow.period == data.period,
                    GoalRow.period_start.in_([start, next_start]),
                )
            )
        )
        taken = {r.title.casefold() for r in rows if r.period_start == next_start}
        current = [r for r in rows if r.period_start == start and r.status == "active"]
        created: list[Goal] = []
        for goal in await self._to_goals(current):
            if goal.progress.percent >= 100 or goal.title.casefold() in taken:
                continue
            left = None
            if goal.progress_mode == "target" and goal.target_value is not None:
                left = goal.target_value - goal.progress.done
                if left <= 0:
                    continue
            created.append(
                await self.create(
                    GoalCreate(
                        title=goal.title,
                        period=data.period,
                        period_start=next_start,
                        progress_mode=goal.progress_mode,
                        target_value=left,
                        unit=goal.unit,
                        color=goal.color,
                        work_days=goal.work_days,
                    )
                )
            )
        return created

    # ---------- internals ----------

    async def _target_goal(self, goal_id: UUID) -> GoalRow:
        row = await self._goal(goal_id)
        if row.progress_mode != "target" or not row.target_value or row.period == "day":
            raise invalid("Only monthly and weekly goals with a number target have a breakdown")
        return row

    def _weeks(self, row: GoalRow) -> list[tuple[date, date]]:
        if row.period == "month":
            return month_weeks(row.period_start)
        return [(row.period_start, period_end("week", row.period_start))]

    async def _targets(self, goal_id: UUID) -> tuple[dict[date, Decimal], dict[date, Decimal]]:
        weeks: dict[date, Decimal] = {}
        day_map: dict[date, Decimal] = {}
        for level, day, value in await self.session.execute(
            select(GoalTargetRow.level, GoalTargetRow.date, GoalTargetRow.target_value).where(
                GoalTargetRow.goal_id == goal_id, GoalTargetRow.user_id == self.user_id
            )
        ):
            (weeks if level == "week" else day_map)[day] = value
        return weeks, day_map

    async def _done_by_day(self, row: GoalRow) -> dict[date, Decimal]:
        """What was logged each day, with what finished weekly goals add to a month."""
        done: dict[date, Decimal] = defaultdict(lambda: ZERO)
        for day, total in await self.session.execute(
            select(GoalLogRow.date, func.sum(GoalLogRow.value))
            .where(GoalLogRow.goal_id == row.id, GoalLogRow.user_id == self.user_id)
            .group_by(GoalLogRow.date)
        ):
            done[day] = total
        for feed in (await weekly_feeds(self.session, self.user_id, [row])).values():
            for day, amount in feed.amounts.items():
                done[day] += amount
        return dict(done)

    async def _replace_days(self, goal_id: UUID, start: date, end: date) -> None:
        await self.session.execute(
            delete(GoalTargetRow).where(
                GoalTargetRow.goal_id == goal_id,
                GoalTargetRow.level == "day",
                GoalTargetRow.date.between(start, end),
            )
        )

    async def _put(self, rows: list[TargetRow], goal_id: UUID) -> None:
        if not rows:
            return
        stmt = insert(GoalTargetRow).values(
            [
                {
                    "user_id": self.user_id,
                    "goal_id": goal_id,
                    "level": r.level,
                    "date": r.date,
                    "target_value": r.value,
                }
                for r in rows
            ]
        )
        await self.session.execute(
            stmt.on_conflict_do_update(
                constraint="goal_targets_unique",
                set_={"target_value": stmt.excluded.target_value},
            )
        )

    async def _sum_week(self, goal_id: UUID, start: date, end: date) -> None:
        """A monthly goal's week target follows its days after a day edit."""
        week_rows = await self.session.scalar(
            select(func.count()).where(
                GoalTargetRow.goal_id == goal_id,
                GoalTargetRow.level == "week",
                GoalTargetRow.date == start,
            )
        )
        if not week_rows:
            return  # weekly goals have no week row
        total = await self.session.scalar(
            select(func.coalesce(func.sum(GoalTargetRow.target_value), 0)).where(
                GoalTargetRow.goal_id == goal_id,
                GoalTargetRow.level == "day",
                GoalTargetRow.date.between(start, end),
            )
        )
        await self._put([TargetRow("week", start, Decimal(total or 0))], goal_id)


def get_plan_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> PlanService:
    return PlanService(session, user.id, today)
