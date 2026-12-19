from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.cache import cached
from app.core.db import get_session
from app.core.redis import get_redis
from app.profiles.deps import get_profile, get_today
from app.profiles.schemas import Profile
from app.progress.registry import Window
from app.progress.schemas import Period, ProgressReport
from app.progress.service import build_report, report_window

router = APIRouter(prefix="/api/progress", tags=["progress"])


@router.get("", response_model=ProgressReport, operation_id="getProgress")
async def get_progress(
    period: Period = Query(default="week"),
    day: date | None = Query(
        default=None, alias="date", description="Any day in the period; defaults to today"
    ),
    user: CurrentUser = Depends(get_current_user),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
    session: AsyncSession = Depends(get_session),
    redis: Redis | None = Depends(get_redis),
) -> ProgressReport:
    """Planned vs achieved for a day, week or month. Cached per user until the next write."""
    start, end = report_window(period, day or today)
    now = datetime.now(UTC)
    w = Window(session, user.id, start, end, today, ZoneInfo(profile.timezone))
    # The day chart's "future" hours move with the clock, so its key includes the hour.
    name = f"progress:{period}:{start}:{today}" + (f":{now.hour}" if period == "day" else "")
    return await cached(redis, user.id, name, ProgressReport, lambda: build_report(w, period, now))
