"""Year in review (SPEC 3.5): /api/review."""

from datetime import date
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

import app.review.hooks  # noqa: F401  (the 31 December push)
from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile
from app.review.schemas import YearReview
from app.review.service import year_review

router = APIRouter(prefix="/api/review", tags=["review"])


@router.get("/year", response_model=YearReview, operation_id="yearReview")
async def year(
    year: int | None = Query(default=None, description="Defaults to this year"),
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
) -> YearReview:
    """One year's focus, to-dos, habits, journal, money, reading and manifestations."""
    chosen = year or today.year
    if not 2000 <= chosen <= today.year:
        raise invalid("Choose this year or an earlier one")
    return await year_review(session, user.id, chosen, today, ZoneInfo(profile.timezone))
