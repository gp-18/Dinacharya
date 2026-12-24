"""The notification's buttons, "Snooze 10 min" and "Done" (no sign-in; the signed token
is the permission): POST /api/reminders/snooze and /api/reminders/done."""

from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field
from redis.asyncio import Redis
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

import app.reminders.snooze  # noqa: F401  (registers the snoozed source)
from app.core.cache import invalidate
from app.core.db import get_session
from app.core.redis import get_redis
from app.core.schemas import Schema
from app.habits.models import HabitLogRow, HabitRow
from app.habits.service import rule_of, set_count
from app.profiles.models import ProfileRow
from app.reminders.models import ReminderSnoozeRow
from app.reminders.snooze import DONE_SOURCES, snooze_until, token_hash, verify
from app.todos.models import TodoRow
from app.todos.schemas import TodoUpdate
from app.todos.service import TodoService

router = APIRouter(prefix="/api/reminders", tags=["reminders"])
_DAY = timedelta(days=1)


class SnoozeRequest(Schema):
    token: str = Field(min_length=10, max_length=4000)


@router.post(
    "/snooze",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    operation_id="snoozeReminder",
)
async def snooze(body: SnoozeRequest, session: AsyncSession = Depends(get_session)) -> Response:
    """Send the same reminder again in 10 minutes. Each notification snoozes once."""
    now = datetime.now(UTC)
    payload = verify(body.token, now)
    if payload is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This snooze link has expired")
    user_id = UUID(payload["u"])
    # Old snoozes have done their job; keep the table tiny.
    await session.execute(
        delete(ReminderSnoozeRow).where(
            ReminderSnoozeRow.user_id == user_id,
            ReminderSnoozeRow.fire_at < now - _DAY,
        )
    )
    await session.execute(
        insert(ReminderSnoozeRow)
        .values(
            user_id=user_id,
            token_hash=token_hash(body.token),
            source=str(payload["s"])[:20],
            source_id=UUID(payload["i"]),
            title=str(payload["t"])[:200],
            body=str(payload["b"])[:500],
            url=str(payload["l"])[:200],
            fire_at=snooze_until(now),
        )
        .on_conflict_do_nothing(index_elements=[ReminderSnoozeRow.token_hash])
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class DoneResult(Schema):
    done: bool = Field(description="False when the item is gone, or there was nothing to tick")


@router.post("/done", response_model=DoneResult, operation_id="doneFromReminder")
async def done(
    body: SnoozeRequest,
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
) -> DoneResult:
    """Tick the to-do or habit the reminder is about, from the lock screen."""
    payload = verify(body.token, datetime.now(UTC))
    if payload is None or payload["s"] not in DONE_SOURCES or "o" not in payload:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This link has expired")
    user_id, item_id = UUID(payload["u"]), UUID(payload["i"])
    profile = await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id))
    if profile is None:
        return DoneResult(done=False)
    tz = ZoneInfo(profile.timezone)
    day = datetime.fromtimestamp(int(payload["o"]), UTC).astimezone(tz).date()
    if payload["s"] == "todo":
        ticked = await _tick_todo(session, user_id, item_id, datetime.now(tz).date())
    else:
        ticked = await _tick_habit(session, user_id, item_id, day)
    if ticked:
        await session.flush()
        await invalidate(redis, user_id)
    return DoneResult(done=ticked)


async def _tick_todo(session: AsyncSession, user_id: UUID, todo_id: UUID, today: date) -> bool:
    row = await session.scalar(
        select(TodoRow).where(
            TodoRow.id == todo_id, TodoRow.user_id == user_id, TodoRow.dismissed_at.is_(None)
        )
    )
    if row is None or row.done_at is not None:
        return False
    # Through the service, so a goal to-do logs its progress like a tap in the app.
    await TodoService(session, user_id, today).update(todo_id, TodoUpdate(done=True))
    return True


async def _tick_habit(session: AsyncSession, user_id: UUID, habit_id: UUID, day: date) -> bool:
    row = await session.scalar(
        select(HabitRow).where(
            HabitRow.id == habit_id, HabitRow.user_id == user_id, HabitRow.archived.is_(False)
        )
    )
    if row is None or not rule_of(row).scheduled(day):
        return False
    count = await session.scalar(
        select(HabitLogRow.count).where(
            HabitLogRow.user_id == user_id,
            HabitLogRow.habit_id == habit_id,
            HabitLogRow.log_date == day,
        )
    )
    if (count or 0) >= row.target_count:
        return False
    await set_count(session, user_id, habit_id, day, row.target_count)
    return True
