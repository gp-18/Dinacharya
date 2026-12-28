"""The notification's buttons, "Snooze 10 min" and "Done" (no sign-in; the signed token
is the permission): POST /api/reminders/snooze and /api/reminders/done."""

from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field
from redis.asyncio import Redis
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

import app.reminders.snooze  # noqa: F401  (registers the snoozed source)
from app.core.auth import get_current_user
from app.core.cache import invalidate
from app.core.db import get_session
from app.core.redis import get_redis
from app.core.schemas import Schema
from app.cron.health import REMINDERS, is_late, last_run
from app.profiles.models import ProfileRow
from app.reminders.actions import tick_habit, tick_todo
from app.reminders.models import ReminderSnoozeRow
from app.reminders.snooze import DONE_SOURCES, snooze_until, token_hash, verify

router = APIRouter(prefix="/api/reminders", tags=["reminders"])
_DAY = timedelta(days=1)


class ReminderHealth(Schema):
    last_run_at: datetime | None = Field(description="When the 5-minute job last ran")
    late: bool = Field(description="20 minutes or more without a run")


@router.get(
    "/health",
    response_model=ReminderHealth,
    operation_id="reminderHealth",
    dependencies=[Depends(get_current_user)],
)
async def health(session: AsyncSession = Depends(get_session)) -> ReminderHealth:
    """Are reminders still going out? (Settings, and a banner when they aren't.)"""
    ran_at = await last_run(session, REMINDERS)
    return ReminderHealth(last_run_at=ran_at, late=is_late(ran_at, datetime.now(UTC)))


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
        ticked = await tick_todo(session, user_id, item_id, datetime.now(tz).date())
    else:
        ticked = await tick_habit(session, user_id, item_id, day)
    if ticked:
        await session.flush()
        await invalidate(redis, user_id)
    return DoneResult(done=ticked)
