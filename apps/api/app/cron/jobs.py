"""Once-a-run jobs for each user (SPEC 9): areas register them like reminder sources."""

from collections.abc import Awaitable, Callable
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow
from app.todos.service import TodoService

DailyJob = Callable[[AsyncSession, ProfileRow, date], Awaitable[None]]
JOBS: list[DailyJob] = []


def daily_job(job: DailyJob) -> DailyJob:
    """Runs on every cron call with the user's local today, so it must be idempotent."""
    JOBS.append(job)
    return job


@daily_job
async def goal_todos(session: AsyncSession, profile: ProfileRow, today: date) -> None:
    """Goal to-dos exist before anyone opens the app, so they can be reminded."""
    await TodoService(session, profile.user_id, today).generate_goal_todos(today)
