"""Once-a-run jobs for each user (SPEC 9): areas register them like reminder sources."""

from collections.abc import Awaitable, Callable
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow

DailyJob = Callable[[AsyncSession, ProfileRow, date], Awaitable[None]]
JOBS: list[DailyJob] = []


def daily_job(job: DailyJob) -> DailyJob:
    """Runs on every cron call with the user's local today, so it must be idempotent."""
    JOBS.append(job)
    return job
