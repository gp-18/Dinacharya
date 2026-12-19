"""Pomodoro sessions (SPEC 3.14, 4, 7). The browser runs the timer from the clock and
posts the session when it ends; a finished focus session feeds its to-do, its goal
(when the goal counts hours or minutes) and focus time on Progress."""

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid, not_found
from app.core.rate_limit import WRITE
from app.goals.models import GoalLogRow, GoalRow
from app.pomodoro.models import PomodoroSessionRow
from app.pomodoro.schemas import Session, SessionCreate
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile
from app.todos.models import TodoRow

router = APIRouter(prefix="/api/pomodoro", tags=["pomodoro"])

HOUR_UNITS = {"h", "hr", "hrs", "hour", "hours"}
MINUTE_UNITS = {"m", "min", "mins", "minute", "minutes"}


def goal_amount(unit: str | None, minutes: int) -> Decimal | None:
    """What a focus session adds to a goal: hours or minutes, else nothing."""
    u = (unit or "").strip().lower()
    if u in HOUR_UNITS:
        return (Decimal(minutes) / 60).quantize(Decimal("0.01"))
    if u in MINUTE_UNITS:
        return Decimal(minutes)
    return None


def day_bounds(start: date, end: date, tz: ZoneInfo) -> tuple[datetime, datetime]:
    return (
        datetime.combine(start, time.min, tz),
        datetime.combine(end + timedelta(days=1), time.min, tz),
    )


@router.post(
    "/sessions",
    response_model=Session,
    status_code=status.HTTP_201_CREATED,
    operation_id="createPomodoroSession",
    dependencies=WRITE,
)
async def create_session(
    body: SessionCreate,
    user: CurrentUser = Depends(get_current_user),
    profile: Profile = Depends(get_profile),
    session: AsyncSession = Depends(get_session),
) -> Session:
    goal_id = body.goal_id
    todo = None
    if body.todo_id:
        todo = await session.scalar(
            select(TodoRow).where(TodoRow.id == body.todo_id, TodoRow.user_id == user.id)
        )
        if todo is None:
            raise not_found("To-do")
        goal_id = goal_id or todo.goal_id
    goal = None
    if goal_id:
        goal = await session.scalar(
            select(GoalRow).where(GoalRow.id == goal_id, GoalRow.user_id == user.id)
        )
        if goal is None:
            raise invalid("Goal not found")

    row = PomodoroSessionRow(
        user_id=user.id, **body.model_dump(exclude={"goal_id"}), goal_id=goal_id
    )
    session.add(row)
    await session.flush()

    if body.kind == "focus" and row.minutes:
        if todo is not None:
            await session.execute(
                update(TodoRow)
                .where(TodoRow.id == todo.id)
                .values(actual_minutes=TodoRow.actual_minutes + row.minutes)
            )
        amount = (
            goal_amount(goal.unit, row.minutes) if goal and goal.progress_mode == "target" else None
        )
        if goal is not None and amount:
            local_day = body.started_at.astimezone(ZoneInfo(profile.timezone)).date()
            session.add(
                GoalLogRow(
                    user_id=user.id,
                    goal_id=goal.id,
                    date=local_day,
                    value=amount,
                    source="pomodoro",
                )
            )
        await session.flush()
    return Session.model_validate(row)


@router.get("/sessions", response_model=list[Session], operation_id="listPomodoroSessions")
async def list_sessions(
    start: date | None = Query(default=None, description="Defaults to today"),
    end: date | None = Query(default=None, description="Defaults to start"),
    user: CurrentUser = Depends(get_current_user),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
    session: AsyncSession = Depends(get_session),
) -> list[Session]:
    start = start or today
    end = end or start
    if end < start or (end - start).days > 62:
        raise invalid("end must be on or after start, at most 62 days later")
    lo, hi = day_bounds(start, end, ZoneInfo(profile.timezone))
    rows = await session.scalars(
        select(PomodoroSessionRow)
        .where(
            PomodoroSessionRow.user_id == user.id,
            PomodoroSessionRow.started_at >= lo,
            PomodoroSessionRow.started_at < hi,
        )
        .order_by(PomodoroSessionRow.started_at)
    )
    return [Session.model_validate(r) for r in rows]
