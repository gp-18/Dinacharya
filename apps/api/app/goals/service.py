"""Goals: CRUD, steps, logs and progress for one user."""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import Depends
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.goals.breakdown import breakdown
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.goals.periods import PARENT_PERIOD, Period, overlaps, period_end, period_start
from app.goals.progress import Counts, compute_progress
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
                GoalRow.period_start <= end,
                GoalRow.period_start >= start - timedelta(days=31),
            )
        )
        matching = [r for r in rows if overlaps(r.period_start, _end(r), start, end)]
        matching.sort(key=lambda r: (PERIOD_ORDER[r.period], r.period_start, r.created_at))
        return await self._to_goals(matching)

    async def get(self, goal_id: UUID) -> Goal:
        return (await self._to_goals([await self._goal(goal_id)]))[0]

    async def create(self, data: GoalCreate) -> Goal:
        start = period_start(data.period, data.period_start)
        await self._check_parent(data.period, start, data.parent_id, goal_id=None)
        row = GoalRow(
            user_id=self.user_id,
            **data.model_dump(exclude={"period_start", "work_days"}),
            period_start=start,
            work_days=sorted(set(data.work_days)),
            manual_progress=0,
            status="active",
        )
        self.session.add(row)
        await self.session.flush()
        await self._sync_targets(row)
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
        changes["period_start"] = start
        for key, value in changes.items():
            setattr(row, key, value)
        await self.session.flush()
        if retarget:
            await self._sync_targets(row)
        return await self.get(row.id)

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
            step.title = changes["title"]
        if "planned_date" in changes:
            step.planned_date = changes["planned_date"]
        if changes.get("done") is not None:
            await set_step_done(self.session, step.id, done=changes["done"])
        await self.session.flush()
        return await self.get(goal_id)

    async def delete_step(self, goal_id: UUID, step_id: UUID) -> Goal:
        await self.session.delete(await self._step(goal_id, step_id))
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
        if not overlaps(start, period_end(period, start), parent.period_start, _end(parent)):
            raise invalid("The parent goal's period must overlap this goal's period")

    async def _sync_targets(self, row: GoalRow) -> None:
        """Keep the default breakdown in step with the goal (SPEC 3.4, 3.6).

        Changing a target only rewrites future days; today and past days keep the
        targets their to-dos were made from. Days outside the period are dropped.
        """
        start, end = row.period_start, _end(row)
        await self.session.execute(
            delete(GoalTargetRow).where(
                GoalTargetRow.goal_id == row.id,
                (GoalTargetRow.level == "week")
                | (GoalTargetRow.date > self.today)
                | (GoalTargetRow.date < start)
                | (GoalTargetRow.date > end),
            )
        )
        if row.progress_mode != "target" or not row.target_value:
            return
        values = [
            {
                "user_id": self.user_id,
                "goal_id": row.id,
                "level": t.level,
                "date": t.date,
                "target_value": t.value,
            }
            for t in breakdown(row.period, start, row.target_value, row.work_days)  # type: ignore[arg-type]
        ]
        await self.session.execute(insert(GoalTargetRow).values(values).on_conflict_do_nothing())

    async def _to_goals(self, rows: list[GoalRow]) -> list[Goal]:
        if not rows:
            return []
        ids = [r.id for r in rows]
        logged: dict[UUID, Decimal] = {
            goal_id: total
            for goal_id, total in await self.session.execute(
                select(GoalLogRow.goal_id, func.sum(GoalLogRow.value))
                .where(GoalLogRow.goal_id.in_(ids))
                .group_by(GoalLogRow.goal_id)
            )
        }
        todo_counts = {
            goal_id: (total, done)
            for goal_id, total, done in await self.session.execute(
                select(TodoRow.goal_id, func.count(), func.count(TodoRow.done_at))
                .where(TodoRow.goal_id.in_(ids), TodoRow.dismissed_at.is_(None))
                .group_by(TodoRow.goal_id)
            )
        }
        steps: dict[UUID, list[GoalStepRow]] = defaultdict(list)
        for step in await self.session.scalars(
            select(GoalStepRow)
            .where(GoalStepRow.goal_id.in_(ids))
            .order_by(GoalStepRow.sort_order, GoalStepRow.created_at)
        ):
            steps[step.goal_id].append(step)

        goals = []
        for r in rows:
            goal_steps = steps[r.id]
            todos_total, todos_done = todo_counts.get(r.id, (0, 0))
            counts = Counts(
                logged=logged.get(r.id) or Decimal(0),
                steps_done=sum(1 for s in goal_steps if s.done_at),
                steps_total=len(goal_steps),
                todos_done=todos_done,
                todos_total=todos_total,
            )
            goals.append(
                Goal(
                    id=r.id,
                    title=r.title,
                    period=r.period,
                    period_start=r.period_start,
                    period_end=_end(r),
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
                        counts=counts,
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


def _end(row: GoalRow) -> date:
    return period_end(row.period, row.period_start)  # type: ignore[arg-type]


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
