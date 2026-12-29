"""To-dos: today's goal-derived to-dos plus the user's own (SPEC 3.1, 3.6)."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import Depends
from sqlalchemy import delete, func, literal, nulls_last, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.blocks.models import TimeBlockRow
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.core.times import LAST_MINUTE, minutes_of, time_of
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.goals.service import set_step_done
from app.profiles.deps import get_today
from app.todos.models import TodoRow
from app.todos.schemas import GoalRef, Share, Todo, TodoCreate, TodoDay, TodoUpdate

GOAL_COLUMNS = ["user_id", "title", "date", "source", "goal_id"]
NOT_NULL = {"title", "date", "notes", "priority", "tags", "pinned", "pomodoros_planned", "done"}
MAX_CHAIN = 3  # day -> week -> month


class TodoService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    async def day(self, day: date) -> TodoDay:
        if day == self.today:
            await self.generate_goal_todos(day)
        rows = list(
            await self.session.scalars(
                select(TodoRow)
                .where(
                    TodoRow.user_id == self.user_id,
                    TodoRow.date == day,
                    TodoRow.dismissed_at.is_(None),
                )
                .order_by(
                    TodoRow.smaller_version_of.is_(None),
                    TodoRow.pinned.desc(),
                    nulls_last(TodoRow.time.asc()),
                    TodoRow.created_at,
                    TodoRow.id,
                )
            )
        )
        return TodoDay(date=day, items=await self._to_todos(rows))

    async def generate_goal_todos(self, day: date) -> None:
        """Create the day's to-dos from goal day targets, goal steps and day goals.

        Idempotent: unique indexes allow one to-do per target, per step and per
        day goal, so running this on every open of the day is safe, and a
        dismissed to-do is never made again.
        """
        active = (GoalRow.user_id == self.user_id) & (GoalRow.status == "active")
        from_targets = (
            select(
                GoalTargetRow.user_id,
                GoalRow.title,
                GoalTargetRow.date,
                literal("goal"),
                GoalRow.id,
                GoalTargetRow.id,
            )
            .join(GoalRow, GoalRow.id == GoalTargetRow.goal_id)
            .where(
                active,
                GoalRow.progress_mode == "target",
                GoalTargetRow.level == "day",
                GoalTargetRow.date == day,
                GoalTargetRow.target_value > 0,
            )
        )
        from_steps = (
            select(
                GoalStepRow.user_id,
                GoalStepRow.title,
                GoalStepRow.planned_date,
                literal("goal"),
                GoalRow.id,
                GoalStepRow.id,
            )
            .join(GoalRow, GoalRow.id == GoalStepRow.goal_id)
            .where(active, GoalStepRow.planned_date == day, GoalStepRow.done_at.is_(None))
        )
        # A day goal that isn't target-based is itself today's to-do.
        from_day_goals = select(
            GoalRow.user_id, GoalRow.title, GoalRow.period_start, literal("goal"), GoalRow.id
        ).where(
            active,
            GoalRow.period == "day",
            GoalRow.period_start == day,
            GoalRow.progress_mode != "target",
        )
        # Don't miss twice (SPEC 3.14): yesterday's missed goal to-do comes back first,
        # as a smaller version (half the share and half the estimate).
        missed = TodoRow.__table__.alias("missed")
        from_missed = select(
            missed.c.user_id,
            func.left(missed.c.title, 280) + literal(" (smaller version)"),
            literal(day),
            literal("goal"),
            missed.c.goal_id,
            missed.c.id,
            func.ceil(missed.c.est_minutes / 2.0).cast(TodoRow.est_minutes.type),
        ).where(
            missed.c.user_id == self.user_id,
            missed.c.date == day - timedelta(days=1),
            missed.c.source == "goal",
            missed.c.goal_target_id.is_not(None),
            missed.c.done_at.is_(None),
            missed.c.dismissed_at.is_(None),
            missed.c.smaller_version_of.is_(None),
        )
        for columns, query in (
            ([*GOAL_COLUMNS, "smaller_version_of", "est_minutes"], from_missed),
            ([*GOAL_COLUMNS, "goal_target_id"], from_targets),
            ([*GOAL_COLUMNS, "goal_step_id"], from_steps),
            (GOAL_COLUMNS, from_day_goals),
        ):
            # include_defaults=False: a Python default (the uuid4 id) would be evaluated
            # once and shared by every selected row; let Postgres make each id.
            await self.session.execute(
                insert(TodoRow)
                .from_select(columns, query, include_defaults=False)
                .on_conflict_do_nothing()
            )

    async def create(self, data: TodoCreate) -> Todo:
        if data.goal_id:
            await self._check_goal(data.goal_id)
        row = TodoRow(
            user_id=self.user_id,
            **data.model_dump(exclude={"date"}),
            date=data.date or self.today,
            source="own",
            actual_minutes=0,
        )
        self.session.add(row)
        await self.session.flush()
        return (await self._to_todos([row]))[0]

    async def update(self, todo_id: UUID, data: TodoUpdate) -> Todo:
        row = await self._todo(todo_id)
        changes: dict[str, Any] = data.model_dump(exclude_unset=True)
        if nulls := sorted(k for k, v in changes.items() if v is None and k in NOT_NULL):
            raise invalid(f"These fields can't be empty: {', '.join(nulls)}")
        if changes.get("goal_id"):
            await self._check_goal(changes["goal_id"])
        done = changes.pop("done", None)

        new_date = changes.get("date")
        if new_date and new_date != row.date and not row.done_at:
            changes["moved_from_date"] = row.date
            if new_date > row.date:
                changes["times_moved"] = row.times_moved + 1
        for key, value in changes.items():
            setattr(row, key, value)
        if changes.keys() & {"time", "est_minutes"}:
            await self._move_blocks(row, cleared="time" in changes and row.time is None)
        if done is not None and done != bool(row.done_at):
            await self._set_done(row, done)
        await self.session.flush()
        return (await self._to_todos([row]))[0]

    async def delete(self, todo_id: UUID) -> None:
        row = await self._todo(todo_id)
        if row.source == "goal":
            # Keep the row so the goal doesn't make it again today.
            row.dismissed_at = datetime.now(UTC)
        else:
            await self.session.delete(row)

    # ---------- internals ----------

    async def _move_blocks(self, row: TodoRow, *, cleared: bool) -> None:
        """Plan my day gives a to-do a time block; a new time or estimate moves that block,
        so the timeline shows the to-do once."""
        blocks = await self.session.scalars(
            select(TimeBlockRow).where(
                TimeBlockRow.user_id == self.user_id,
                TimeBlockRow.todo_id == row.id,
                TimeBlockRow.date == row.date,
            )
        )
        for block in blocks:
            if cleared:
                await self.session.delete(block)
                continue
            start = minutes_of(row.time or block.start_time)
            length = row.est_minutes or minutes_of(block.end_time) - minutes_of(block.start_time)
            # Keep it inside the day and at least a minute long.
            start = min(start, LAST_MINUTE - 1)
            block.start_time = time_of(start)
            block.end_time = time_of(min(start + length, LAST_MINUTE))

    async def _set_done(self, row: TodoRow, done: bool) -> None:
        """Ticking a goal to-do logs progress to its goal (SPEC 3.6); unticking undoes it."""
        row.done_at = datetime.now(UTC) if done else None
        if row.goal_step_id:
            await set_step_done(self.session, row.goal_step_id, done=done)
        if row.goal_target_id and row.goal_id:
            if done:
                share = await self.session.scalar(
                    select(GoalTargetRow.target_value).where(GoalTargetRow.id == row.goal_target_id)
                )
                if share:
                    await self.session.execute(
                        insert(GoalLogRow)
                        .values(
                            user_id=self.user_id,
                            goal_id=row.goal_id,
                            date=row.date,
                            value=share,
                            source="task",
                            todo_id=row.id,
                        )
                        .on_conflict_do_nothing()
                    )
            else:
                await self.session.execute(delete(GoalLogRow).where(GoalLogRow.todo_id == row.id))
        elif row.smaller_version_of and row.goal_id:
            if done:
                share = await self._smaller_share(row.smaller_version_of)
                if share:
                    await self.session.execute(
                        insert(GoalLogRow)
                        .values(
                            user_id=self.user_id,
                            goal_id=row.goal_id,
                            date=row.date,
                            value=share,
                            source="task",
                            todo_id=row.id,
                        )
                        .on_conflict_do_nothing()
                    )
            else:
                await self.session.execute(delete(GoalLogRow).where(GoalLogRow.todo_id == row.id))

    async def _smaller_share(self, missed_id: UUID) -> Decimal | None:
        """Half of the missed to-do's share, rounded up to a whole unit when it was whole."""
        full = await self.session.scalar(
            select(GoalTargetRow.target_value)
            .join(TodoRow, TodoRow.goal_target_id == GoalTargetRow.id)
            .where(TodoRow.id == missed_id)
        )
        return smaller(full) if full else None

    async def _todo(self, todo_id: UUID) -> TodoRow:
        row = await self.session.scalar(
            select(TodoRow).where(
                TodoRow.id == todo_id,
                TodoRow.user_id == self.user_id,
                TodoRow.dismissed_at.is_(None),
            )
        )
        if row is None:
            raise not_found("To-do")
        return row

    async def _check_goal(self, goal_id: UUID) -> None:
        exists = await self.session.scalar(
            select(GoalRow.id).where(GoalRow.id == goal_id, GoalRow.user_id == self.user_id)
        )
        if exists is None:
            raise invalid("Goal not found")

    async def _to_todos(self, rows: list[TodoRow]) -> list[Todo]:
        goals = await self._goals_with_parents({r.goal_id for r in rows if r.goal_id})
        target_ids = [r.goal_target_id for r in rows if r.goal_target_id]
        shares: dict[UUID, Decimal] = {}
        if target_ids:
            shares = {
                target_id: value
                for target_id, value in await self.session.execute(
                    select(GoalTargetRow.id, GoalTargetRow.target_value).where(
                        GoalTargetRow.id.in_(target_ids)
                    )
                )
            }
        smaller_of = {r.smaller_version_of for r in rows if r.smaller_version_of}
        smaller_shares: dict[UUID, Decimal] = {}
        if smaller_of:
            smaller_shares = {
                todo_id: smaller(value)
                for todo_id, value in await self.session.execute(
                    select(TodoRow.id, GoalTargetRow.target_value)
                    .join(GoalTargetRow, GoalTargetRow.id == TodoRow.goal_target_id)
                    .where(TodoRow.id.in_(smaller_of))
                )
            }
        todos = []
        for r in rows:
            chain = _chain(r.goal_id, goals)
            share_value = (
                shares.get(r.goal_target_id)
                if r.goal_target_id
                else smaller_shares.get(r.smaller_version_of)
                if r.smaller_version_of
                else None
            )
            todos.append(
                Todo(
                    id=r.id,
                    title=r.title,
                    notes=r.notes,
                    date=r.date,
                    time=r.time,
                    source=r.source,
                    goal_id=r.goal_id,
                    est_minutes=r.est_minutes,
                    actual_minutes=r.actual_minutes,
                    priority=r.priority,
                    tags=r.tags,
                    pinned=r.pinned,
                    pomodoros_planned=r.pomodoros_planned,
                    done=r.done_at is not None,
                    moved_from_date=r.moved_from_date,
                    times_moved=r.times_moved or 0,
                    dont_miss_twice=r.smaller_version_of is not None,
                    share=(
                        Share(value=share_value, unit=goals[r.goal_id].unit)
                        if share_value is not None and r.goal_id in goals
                        else None
                    ),
                    chain=[
                        GoalRef(
                            id=g.id,
                            title=g.title,
                            period=g.period,
                            period_start=g.period_start,
                        )
                        for g in chain
                    ],
                )
            )
        return todos

    async def _goals_with_parents(self, ids: set[UUID]) -> dict[UUID, GoalRow]:
        found: dict[UUID, GoalRow] = {}
        for _ in range(MAX_CHAIN):
            missing = ids - found.keys()
            if not missing:
                break
            rows = await self.session.scalars(
                select(GoalRow).where(GoalRow.id.in_(missing), GoalRow.user_id == self.user_id)
            )
            for row in rows:
                found[row.id] = row
            ids = {r.parent_id for r in found.values() if r.parent_id} | ids
        return found


def smaller(share: Decimal) -> Decimal:
    """Half a share: 2 problems -> 1, 3 -> 2, 1.5 h -> 0.75 h."""
    half = share / 2
    return (
        half.to_integral_value(rounding="ROUND_CEILING")
        if share == share.to_integral_value()
        else half
    )


def _chain(goal_id: UUID | None, goals: dict[UUID, GoalRow]) -> list[GoalRow]:
    chain: list[GoalRow] = []
    while goal_id and goal_id in goals and len(chain) < MAX_CHAIN:
        chain.append(goals[goal_id])
        goal_id = goals[goal_id].parent_id
    return chain


def get_todo_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
) -> TodoService:
    return TodoService(session, user.id, today)
