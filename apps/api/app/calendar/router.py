from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.calendar.schemas import CalendarItem
from app.calendar.sources import collect
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid

router = APIRouter(prefix="/api/calendar", tags=["calendar"])

MAX_DAYS = 62


@router.get("", response_model=list[CalendarItem], operation_id="listCalendar")
async def list_calendar(
    start: date = Query(),
    end: date = Query(),
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> list[CalendarItem]:
    """Everything on the calendar between two days, in day and time order."""
    if end < start or (end - start).days > MAX_DAYS:
        raise invalid(f"end must be on or after start, at most {MAX_DAYS} days later")
    return await collect(session, user.id, start, end)
