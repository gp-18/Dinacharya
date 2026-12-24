"""The 52-week savings challenge (SPEC 3.16): a ladder of weekly amounts to tick off."""

from collections import defaultdict
from collections.abc import Sequence
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.savings.models import SavingsChallengeRow, SavingsDepositRow
from app.savings.plan import WEEKS, monday_of, week_number, weekly_amounts
from app.savings.schemas import (
    SavingsChallenge,
    SavingsChallengeCreate,
    SavingsChallengeUpdate,
    SavingsWeek,
)


class SavingsService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.rows = Owned(session, user_id, SavingsChallengeRow, "SavingsChallenge")

    async def list(self) -> list[SavingsChallenge]:
        rows = await self.rows.all(order_by=[SavingsChallengeRow.start_date.desc()])
        saved = await self._saved([r.id for r in rows])
        return [challenge_view(r, saved[r.id], self.today) for r in rows]

    async def get(self, challenge_id: UUID) -> SavingsChallenge:
        row = await self.rows.get(challenge_id)
        return challenge_view(row, (await self._saved([row.id]))[row.id], self.today)

    async def create(self, data: SavingsChallengeCreate) -> SavingsChallenge:
        row = await self.rows.add(
            title=data.title,
            start_amount=data.start_amount,
            goal_amount=data.goal_amount,
            start_date=monday_of(data.start_date or self.today),
        )
        return challenge_view(row, {}, self.today)

    async def rename(self, challenge_id: UUID, data: SavingsChallengeUpdate) -> SavingsChallenge:
        await self.rows.patch(challenge_id, data.model_dump(), {"title"})
        return await self.get(challenge_id)

    async def delete(self, challenge_id: UUID) -> None:
        await self.rows.delete(challenge_id)

    async def mark(self, challenge_id: UUID, week: int) -> SavingsChallenge:
        """Tick a week (any week, in any order). Ticking it again changes nothing."""
        await self.rows.get(challenge_id)
        await self.session.execute(
            insert(SavingsDepositRow)
            .values(user_id=self.user_id, challenge_id=challenge_id, week=week, saved_on=self.today)
            .on_conflict_do_nothing(constraint="savings_week_once")
        )
        return await self.get(challenge_id)

    async def unmark(self, challenge_id: UUID, week: int) -> SavingsChallenge:
        await self.rows.get(challenge_id)
        await self.session.execute(
            delete(SavingsDepositRow).where(
                SavingsDepositRow.user_id == self.user_id,
                SavingsDepositRow.challenge_id == challenge_id,
                SavingsDepositRow.week == week,
            )
        )
        return await self.get(challenge_id)

    async def _saved(self, ids: Sequence[UUID]) -> defaultdict[UUID, dict[int, date]]:
        """Ticked weeks per challenge: week number → the day it was ticked."""
        saved: defaultdict[UUID, dict[int, date]] = defaultdict(dict)
        if ids:
            rows = await self.session.execute(
                select(
                    SavingsDepositRow.challenge_id,
                    SavingsDepositRow.week,
                    SavingsDepositRow.saved_on,
                ).where(
                    SavingsDepositRow.user_id == self.user_id,
                    SavingsDepositRow.challenge_id.in_(ids),
                )
            )
            for challenge_id, week, saved_on in rows:
                saved[challenge_id][week] = saved_on
        return saved


def challenge_view(
    row: SavingsChallengeRow, saved: dict[int, date], today: date
) -> SavingsChallenge:
    """Everything the page and the reminder need, worked out in one place.

    Being on track means as many boxes ticked as weeks begun, whichever boxes they are.
    """
    amounts = weekly_amounts(row.start_amount, row.goal_amount)
    now = week_number(row.start_date, today)
    begun = min(max(now, 0), WEEKS)
    open_weeks = [n for n in range(1, WEEKS + 1) if n not in saved]
    owed = min(max(begun - len(saved), 0), len(open_weeks))
    return SavingsChallenge(
        id=row.id,
        title=row.title,
        start_amount=row.start_amount,
        goal_amount=row.goal_amount,
        start_date=row.start_date,
        end_date=row.start_date + timedelta(weeks=WEEKS, days=-1),
        current_week=now if 1 <= now <= WEEKS else None,
        saved=sum(amounts[n - 1] for n in saved),
        weeks_saved=len(saved),
        weeks_owed=owed,
        owed_amount=sum(amounts[n - 1] for n in open_weeks[:owed]),
        next_week=open_weeks[0] if open_weeks else None,
        weeks=[
            SavingsWeek(
                week=n,
                amount=amounts[n - 1],
                starts_on=row.start_date + timedelta(weeks=n - 1),
                saved_on=saved.get(n),
            )
            for n in range(1, WEEKS + 1)
        ],
    )
