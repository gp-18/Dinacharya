from datetime import date, timedelta
from uuid import UUID

from fastapi import Depends
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid
from app.gita.content import sequence, verse_for
from app.gita.models import GitaReadRow
from app.gita.schemas import Shloka
from app.habits.service import auto_tick
from app.profiles.deps import get_profile, get_today, start_date
from app.profiles.schemas import Profile


def streak(read_days: set[date], today: date) -> int:
    """Consecutive read days ending today, or yesterday if today isn't read yet."""
    day = today if today in read_days else today - timedelta(days=1)
    count = 0
    while day in read_days:
        count += 1
        day -= timedelta(days=1)
    return count


class GitaService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, first_day: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.first_day = first_day

    def _check(self, day: date) -> None:
        if day > self.today:
            raise invalid("Tomorrow's shloka isn't out yet")
        if day < self.first_day:
            raise invalid("That's before your first day with Dinacharya")

    async def day(self, day: date) -> Shloka:
        self._check(day)
        number, verse = verse_for(day, self.first_day)
        read_days = set(
            await self.session.scalars(
                select(GitaReadRow.read_on).where(
                    GitaReadRow.user_id == self.user_id,
                    GitaReadRow.read_on <= self.today,
                    GitaReadRow.read_on >= self.first_day,
                )
            )
        )
        return Shloka(
            date=day,
            chapter=verse.chapter,
            verse=verse.verse,
            sanskrit=verse.sanskrit,
            transliteration=verse.transliteration,
            meaning_en=verse.meaning_en,
            meaning_hi=verse.meaning_hi,
            apply_en=verse.apply_en,
            source=verse.source,
            number=number,
            total=len(sequence()),
            read=day in read_days,
            streak=streak(read_days, self.today),
            first_date=self.first_day,
        )

    async def mark(self, day: date, read: bool) -> Shloka:
        self._check(day)
        if read:
            _, verse = verse_for(day, self.first_day)
            await self.session.execute(
                insert(GitaReadRow)
                .values(user_id=self.user_id, read_on=day, chapter=verse.chapter, verse=verse.verse)
                .on_conflict_do_nothing(index_elements=["user_id", "read_on"])
            )
        else:
            await self.session.execute(
                delete(GitaReadRow).where(
                    GitaReadRow.user_id == self.user_id, GitaReadRow.read_on == day
                )
            )
        await auto_tick(self.session, self.user_id, "shloka", day, done=read)
        return await self.day(day)


def get_gita_service(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    profile: Profile = Depends(get_profile),
    today: date = Depends(get_today),
) -> GitaService:
    return GitaService(session, user.id, today, start_date(profile, today))
