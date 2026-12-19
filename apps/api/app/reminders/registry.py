"""Things that can be due (SPEC 9). Each area registers a source; the cron run asks
every source what falls in the last few minutes for each user."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow


@dataclass(frozen=True, slots=True)
class Due:
    """One notification: `occurrence` is when it happens; remind `offset` minutes before."""

    source: str
    source_id: UUID
    occurrence: datetime
    offset: int
    title: str
    body: str
    url: str

    @property
    def fire_at(self) -> datetime:
        return self.occurrence - timedelta(minutes=self.offset)


@dataclass(frozen=True, slots=True)
class Tick:
    """A cron run for one user: notify what fires in (lo, hi]."""

    session: AsyncSession
    profile: ProfileRow
    lo: datetime
    hi: datetime

    @property
    def user_id(self) -> UUID:
        return self.profile.user_id

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.profile.timezone)

    def fires(self, due: Due) -> bool:
        return self.lo < due.fire_at <= self.hi


ReminderSource = Callable[[Tick], Awaitable[list[Due]]]
SOURCES: list[ReminderSource] = []


def reminder_source(source: ReminderSource) -> ReminderSource:
    SOURCES.append(source)
    return source
