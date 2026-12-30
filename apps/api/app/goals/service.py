"""Goals: CRUD, steps, logs and progress for one user."""

from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import Depends
from sqlalchemy import ColumnElement, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.goals.breakdown import TargetRow, breakdown, only_from
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.goals.periods import PARENT_PERIOD, Period, overlaps, period_start, span
from app.goals.progress import compute_progress
from app.goals.rollup import load_work, weekly_feeds
from app.goals.schemas import (
    Goal,
    GoalCreate,
    GoalUpdate,
    LogCreate,
    Step,
    StepCreate,
    StepUpdate,
)
from app.profiles.deps import get_today
from app.todos.models import TodoRow

PERIOD_ORDER = {"month": 0, "week": 1, "day": 2}
NOT_NULL = {
    "title",
    "period",
    "period_start",
    "progress_mode",
    "status",
    "manual_progress",
    "work_days",
}
TARGET_FIELDS = {"period", "period_start", "progress_mode", "target_value", "work_days"}


class GoalService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    # ---------- goals ----------

    async def in_range(self, start: date, end: date) -> list[Goal]:
        """Goals whose period overlaps [start, end], month before week before day."""
        rows = await self.session.scalars(
            select(GoalRow).where(
                GoalRow.user_id == self.user_id,
                # A month is stored under its 1st, a few days into (or before) its first week.
                GoalRow.period_start <= end + timedelta(days=3),
                GoalRow.period_start >= start - timedelta(days=38),
            )
        )
        matching = [r for r in rows if overlaps(_span(r), (start, end))]
        matching.sort(key=lambda r: (PERIOD_ORDER[r.period], r.period_start, r.created_at))
        return await self._to_goals(matching)

    async def get(self, goal_id: UUID) -> Goal:
        return (await self._to_goals([await self._goal(goal_id)]))[0]

    async def create(self, data: GoalCreate) -> Goal:
        start = period_start(data.period, data.period_start)
        await self._check_parent(data.period, start, data.parent_id, goal_id=None)
        row = GoalRow(
            user_id=self.user_id,
            **data.model_dump(exclude={"period_start", "work_days", "from_today"}),
            period_start=start,
            work_days=sorted(set(data.work_days)),
            manual_progress=0,
            status="active",
        )
        self.session.add(row)
        await self.session.flush()
        await self._sync_targets(row, from_today=data.from_today)
        return await self.get(row.id)

    async def update(self, goal_id: UUID, data: GoalUpdate) -> Goal:
        row = await self._goal(goal_id)
        changes: dict[str, Any] = data.model_dump(exclude_unset=True)
        if changes.get("work_days") is not None:
            changes["work_days"] = sorted(set(changes["work_days"]))
        if nulls := sorted(k for k, v in changes.items() if v is None and k in NOT_NULL):
            raise invalid(f"These fields can't be empty: {', '.join(nulls)}")

        period: Period = changes.get("period", row.period)
        start = period_start(period, changes.get("period_start", row.period_start))
        mode = changes.get("progress_mode", row.progress_mode)
        target = changes.get("target_value", row.target_value)
        if mode == "target" and target is None:
            raise invalid("A target goal needs a target value")
        if changes.keys() & {"parent_id", "period", "period_start"}:
            parent_id = changes.get("parent_id", row.parent_id)
            await self._check_parent(period, start, parent_id, goal_id=row.id)

        retarget = bool(changes.keys() & TARGET_FIELDS)
        if "title" in changes:
            await self._rename_ahead(
                (TodoRow.goal_id == row.id) & TodoRow.goal_step_id.is_(None),
                row.title,
                changes["title"],
            )
        changes["period_start"] = start
        for key, value in changes.items():
            setattr(row, key, value)
        await self.session.flush()
        if retarget:
            await self._sync_targets(row)
        if row.status != "active":
            await self._drop_ahead(TodoRow.goal_id == row.id)
        return await self.get(row.id)

    async def _rename_ahead(self, which: ColumnElement[bool], old: str, new: str) -> None:
        """Goal to-dos made ahead follow a new title, unless they were renamed."""
        await self.session.execute(
            update(TodoRow)
            .where(
                TodoRow.user_id == self.user_id,
                TodoRow.source == "goal",
                TodoRow.date > self.today,
                TodoRow.title == old,
                which,
            )
            .values(title=new)
        )

    async def delete(self, goal_id: UUID) -> None:
        row = await self._goal(goal_id)
        # Unfinished to-dos made from this goal go with it; finished ones stay as history.
        await self.session.execute(
            delete(TodoRow).where(
                TodoRow.goal_id == row.id, TodoRow.source == "goal", TodoRow.done_at.is_(None)
            )
        )
        await self.session.delete(row)

    async def add_log(self, goal_id: UUID, data: LogCreate) -> Goal:
        row = await self._goal(goal_id)
        if row.progress_mode != "target":
            raise invalid("Only target goals take logged amounts")
        self.session.add(
            GoalLogRow(
                user_id=self.user_id,
                goal_id=row.id,
                date=data.date or self.today,
                value=data.value,
                source="manual",
            )
        )
        await self.session.flush()
        return await self.get(row.id)

    # ---------- steps ----------

    async def add_step(self, goal_id: UUID, data: StepCreate) -> Goal:
        goal = await self._goal(goal_id)
        count = await self.session.scalar(
            select(func.count()).where(GoalStepRow.goal_id == goal.id)
        )
        self.session.add(
            GoalStepRow(
                user_id=self.user_id,
                goal_id=goal.id,
                title=data.title,
                planned_date=data.planned_date,
                sort_order=count or 0,
            )
        )
        await self.session.flush()
        return await self.get(goal.id)

    async def update_step(self, goal_id: UUID, step_id: UUID, data: StepUpdate) -> Goal:
        step = await self._step(goal_id, step_id)
        changes = data.model_dump(exclude_unset=True)
        if "title" in changes and changes["title"] is None:
            raise invalid("A step needs a title")
        if "title" in changes:
            await self._rename_ahead(TodoRow.goal_step_id == step.id, step.title, changes["title"])
            step.title = changes["title"]
        if "planned_date" in changes and changes["planned_date"] != step.planned_date:
            step.planned_date = changes["planned_date"]
            # Its open to-do goes along; without a day a step has none.
            todo = (TodoRow.goal_step_id == step.id) & TodoRow.done_at.is_(None)
            await self.session.execute(
                update(TodoRow).where(todo).values(date=step.planned_date)
                if step.planned_date
                else delete(TodoRow).where(todo)
            )
        if changes.get("done") is not None:
            await set_step_done(self.session, step.id, done=changes["done"])
        await self.session.flush()
        return await self.get(goal_id)

    async def delete_step(self, goal_id: UUID, step_id: UUID) -> Goal:
        step = await self._step(goal_id, step_id)
        await self._drop_ahead(TodoRow.goal_step_id == step.id)
        await self.session.delete(step)
        await self.session.flush()
        return await self.get(goal_id)

    # ---------- internals ----------

    async def _goal(self, goal_id: UUID) -> GoalRow:
        row = await self.session.scalar(
            select(GoalRow).where(GoalRow.id == goal_id, GoalRow.user_id == self.user_id)
        )
        if row is None:
            raise not_found("Goal")
        return row

    async def _step(self, goal_id: UUID, step_id: UUID) -> GoalStepRow:
        row = await self.session.scalar(
            select(GoalStepRow).where(
                GoalStepRow.id == step_id,
                GoalStepRow.goal_id == goal_id,
                GoalStepRow.user_id == self.user_id,
            )
        )
        if row is None:
            raise not_found("Step")
        return row

    async def _check_parent(
        self, period: Period, start: date, parent_id: UUID | None, *, goal_id: UUID | None
    ) -> None:
        if parent_id is None:
            return
        expected = PARENT_PERIOD[period]
        if expected is None:
            raise invalid("A monthly goal can't have a parent")
        parent = await self.session.scalar(
            select(GoalRow).where(GoalRow.id == parent_id, GoalRow.user_id == self.user_id)
        )
        if parent is None or parent.id == goal_id:
            raise invalid("Parent goal not found")
        if parent.period != expected:
            raise invalid(f"A {period} goal's parent must be a {expected} goal")
        if not overlaps(span(period, start), _span(parent)):
            raise invalid("The parent goal's period must overlap this goal's period")

    async def _sync_targets(self, row: GoalRow, *, from_today: bool = False) -> None:
        """Keep the default breakdown in step with the goal (SPEC 3.4, 3.6).

        Changing a target only rewrites future days; today and past days keep the
        targets their to-dos were made from. Days outside the period are dropped.
        """
        start, end = _span(row)
        rows: list[TargetRow] = []
        if row.progress_mode == "target" and row.target_value:
            rows = breakdown(row.period, row.period_start, row.target_value, row.work_days)  # type: ignore[arg-type]
            if from_today and start < self.today <= end:
                rows = only_from(rows, self.today)
        await self._replace_targets(
            row.id,
            (GoalTargetRow.level == "week")
            | (GoalTargetRow.date > self.today)
            | (GoalTargetRow.date < start)
            | (GoalTargetRow.date > end),
            [r for r in rows if r.level == "week" or r.date > self.today],
        )
        kept = [r for r in rows if r.level == "day" and r.date <= self.today]
        if kept:
            await self.session.execute(
                insert(GoalTargetRow)
                .values(self._target_values(row.id, kept))
                .on_conflict_do_nothing()
            )

    async def _replace_targets(
        self, goal_id: UUID, old: ColumnElement[bool], rows: list[TargetRow]
    ) -> None:
        """Swap the targets matching `old` for `rows`. One whose day stays keeps its id, so
        the to-do made from it still belongs to it; one that goes takes the to-dos made
        ahead for it along."""
        wanted = {(r.level, r.date) for r in rows}
        gone = [
            target_id
            for target_id, level, day in await self.session.execute(
                select(GoalTargetRow.id, GoalTargetRow.level, GoalTargetRow.date).where(
                    GoalTargetRow.goal_id == goal_id, old
                )
            )
            if (level, day) not in wanted
        ]
        if gone:
            await self._drop_ahead(TodoRow.goal_target_id.in_(gone))
            await self.session.execute(delete(GoalTargetRow).where(GoalTargetRow.id.in_(gone)))
        await self._put(rows, goal_id)

    async def _drop_ahead(self, which: ColumnElement[bool]) -> None:
        """Remove open goal to-dos on later days (made ahead by giving them a time)."""
        await self.session.execute(
            delete(TodoRow).where(
                TodoRow.user_id == self.user_id,
                TodoRow.source == "goal",
                TodoRow.date > self.today,
                TodoRow.done_at.is_(None),
                which,
            )
        )

    def _target_values(self, goal_id: UUID, rows: list[TargetRow]) -> list[dict[str, Any]]:
        return [
            {
                "user_id": self.user_id,
                "goal_id": goal_id,
                "level": r.level,
                "date": r.date,
                "target_value": r.value,
            }
            for r in rows
        ]

    async def _put(self, rows: list[TargetRow], goal_id: UUID) -> None:
        if not rows:
            return
        stmt = insert(GoalTargetRow).values(self._target_values(goal_id, rows))
        await self.session.execute(
            stmt.on_conflict_do_update(
                constraint="goal_targets_unique",
                set_={"target_value": stmt.excluded.target_value},
            )
        )

    async def _to_goals(self, rows: list[GoalRow]) -> list[Goal]:
        if not rows:
            return []
        ids = [r.id for r in rows]
        counts, steps = await load_work(self.session, ids)
        for month_id, feed in (await weekly_feeds(self.session, self.user_id, rows)).items():
            own = counts[month_id]
            # Steps already lay out the month, so weeks without a goal add nothing to it.
            empty = 0 if own.steps_total else feed.empty
            counts[month_id] = replace(
                own,
                weeks_done=feed.done,
                weeks_total=feed.linked + empty,
                weeks_empty=empty,
                from_weeks=sum(feed.amounts.values(), Decimal(0)),
            )

        goals = []
        for r in rows:
            goal_steps = steps[r.id]
            goals.append(
                Goal(
                    id=r.id,
                    title=r.title,
                    period=r.period,
                    period_start=r.period_start,
                    period_end=_span(r)[1],
                    parent_id=r.parent_id,
                    progress_mode=r.progress_mode,
                    target_value=r.target_value,
                    unit=r.unit,
                    manual_progress=r.manual_progress,
                    status=r.status,
                    color=r.color,
                    work_days=list(r.work_days),
                    progress=compute_progress(
                        mode=r.progress_mode,
                        status=r.status,
                        manual_progress=r.manual_progress,
                        target_value=r.target_value,
                        counts=counts[r.id],
                    ),
                    steps=[
                        Step(
                            id=s.id,
                            title=s.title,
                            planned_date=s.planned_date,
                            done=bool(s.done_at),
                        )
                        for s in goal_steps
                    ],
                )
            )
        return goals


def _span(row: GoalRow) -> tuple[date, date]:
    return span(row.period, row.period_start)  # type: ignore[arg-type]


async def set_step_done(session: AsyncSession, step_id: UUID, *, done: bool) -> None:
    """Tick or untick a step and the to-do made from it, keeping both in step."""
    when = datetime.now(UTC) if done else None
    await session.execute(update(GoalStepRow).where(GoalStepRow.id == step_id).values(done_at=when))
    await session.execute(
        update(TodoRow).where(TodoRow.goal_step_id == step_id).values(done_at=when)
    )


def get_goal_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> GoalService:
    return GoalService(session, user.id, today)
