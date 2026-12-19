from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

import app.journal.hooks  # noqa: F401  (attention, reminders, progress)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.journal.schemas import EntryPage, JournalEntry, JournalWrite, MoodOverview
from app.journal.service import JournalService
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile

router = APIRouter(prefix="/api/journal", tags=["journal"])


def get_journal(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    today: date = Depends(get_today),
    profile: Profile = Depends(get_profile),
) -> JournalService:
    return JournalService(session, user.id, today, profile.week_start)


Journal = Annotated[JournalService, Depends(get_journal)]


@router.get("/entries", response_model=EntryPage, operation_id="journalEntries")
async def entries(
    journal: Journal,
    before: date | None = None,
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=30, ge=1, le=100),
) -> EntryPage:
    """Earlier days, newest first; `q` searches every answer."""
    return await journal.page(before, q, limit)


@router.get("/mood", response_model=MoodOverview, operation_id="moodOverview")
async def mood(
    journal: Journal, year: int | None = Query(default=None, ge=2000, le=2100)
) -> MoodOverview:
    return await journal.overview(year)


@router.get("/day/{day}", response_model=JournalEntry, operation_id="journalDay")
async def get_day(day: date, journal: Journal) -> JournalEntry:
    return await journal.get(day)


@router.put(
    "/day/{day}", response_model=JournalEntry, operation_id="writeJournal", dependencies=WRITE
)
async def write_day(day: date, body: JournalWrite, journal: Journal) -> JournalEntry:
    """Save answers or the mood; an entry left empty is removed."""
    return await journal.write(day, body)
