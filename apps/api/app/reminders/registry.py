"""Things that can be due (SPEC 9). Each area registers a source; the cron run asks
every source what falls in the last few minutes for each user."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow

if TYPE_CHECKING:
    from redis.asyncio import Redis

    from app.today.weather import WeatherSource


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
    snoozable: bool = True  # summaries (morning brief, month in money) aren't
    tag: str | None = None  # the notification's tag; the same tag replaces, not stacks
    # The item a snoozed reminder is about (a snooze row is its own source): Done ticks it.
    ref_source: str | None = None
    ref_id: UUID | None = None

    @property
    def ref(self) -> tuple[str, UUID]:
        """The to-do, habit or other item this reminder is about."""
        return (self.ref_source or self.source, self.ref_id or self.source_id)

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
    weather: "WeatherSource | None" = None  # the morning brief's weather line
    redis: "Redis | None" = None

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
