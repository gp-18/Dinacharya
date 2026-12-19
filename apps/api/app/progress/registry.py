"""What Progress measures (SPEC 3.5). Areas, summary tiles and commitments come from
sources each part of the app registers, so Progress never needs to know them all:
reading, gym, spending, savings, prep, mood and the top three join in later phases."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.progress.schemas import AreaRow, Commitment, Stat


@dataclass(frozen=True, slots=True)
class Window:
    session: AsyncSession
    user_id: UUID
    start: date
    end: date
    today: date
    tz: ZoneInfo


AreaSource = Callable[[Window], Awaitable[list[AreaRow]]]
StatSource = Callable[[Window], Awaitable[list[Stat]]]
CommitmentSource = Callable[[Window], Awaitable[list[Commitment]]]

AREAS: list[AreaSource] = []
STATS: list[StatSource] = []
COMMITMENTS: list[CommitmentSource] = []


def area_source(fn: AreaSource) -> AreaSource:
    AREAS.append(fn)
    return fn


def stat_source(fn: StatSource) -> StatSource:
    STATS.append(fn)
    return fn


def commitment_source(fn: CommitmentSource) -> CommitmentSource:
    COMMITMENTS.append(fn)
    return fn
