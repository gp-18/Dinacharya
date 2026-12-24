"""POST /api/reminders/snooze: the notification's "Snooze 10 min" button (no sign-in; the
signed token is the permission)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

import app.reminders.snooze  # noqa: F401  (registers the snoozed source)
from app.core.db import get_session
from app.core.schemas import Schema
from app.reminders.models import ReminderSnoozeRow
from app.reminders.snooze import snooze_until, token_hash, verify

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
