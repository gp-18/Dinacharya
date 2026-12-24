"""Profile persistence. Routers depend on the protocol, not on SQLAlchemy."""

from typing import Any, Protocol
from uuid import UUID

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.profiles.models import ProfileRow
from app.profiles.schemas import Profile, ProfileSettings


class ProfileRepository(Protocol):
    async def get_or_create(self, user_id: UUID, display_name: str = "") -> Profile: ...

    async def save(self, user_id: UUID, settings: ProfileSettings) -> Profile: ...


class SqlProfileRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_or_create(self, user_id: UUID, display_name: str = "") -> Profile:
        """The user's profile; the first call creates it (named from sign-up, if given)."""
        await self._session.execute(
            insert(ProfileRow)
            .values(user_id=user_id, **_columns(ProfileSettings(display_name=display_name)))
            .on_conflict_do_nothing(index_elements=[ProfileRow.user_id])
        )
        row = await self._session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id))
        return Profile.model_validate(row)

    async def save(self, user_id: UUID, settings: ProfileSettings) -> Profile:
        values = _columns(settings)
        row = await self._session.scalar(
            insert(ProfileRow)
            .values(user_id=user_id, **values)
            .on_conflict_do_update(
                index_elements=[ProfileRow.user_id],
                set_=values,
            )
            .returning(ProfileRow)
        )
        return Profile.model_validate(row)


def _columns(settings: ProfileSettings) -> dict[str, Any]:
    # mode="json" turns nested models into plain dicts for the JSONB columns;
    # scalar fields keep their Python types for asyncpg.
    data = settings.model_dump()
    data["targets"] = settings.targets.model_dump(mode="json")
    data["pomodoro"] = settings.pomodoro.model_dump(mode="json")
    data["notify"] = settings.notify.model_dump(mode="json")
    return data


def get_profile_repository(
    session: AsyncSession = Depends(get_session),
) -> ProfileRepository:
    return SqlProfileRepository(session)
