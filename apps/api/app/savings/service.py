"""The 52-week savings challenge (SPEC 3.16): ₹75 in week 1, ₹1,00,000 after 52 weeks."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid, not_found
from app.core.weeks import week_start
from app.savings.models import SavingsChallengeRow, SavingsDepositRow
from app.savings.plan import GOAL, START, TITLE, WEEKS, week_number, weekly_amounts
from app.savings.schemas import SavingsChallenge, SavingsStart, SavingsWeek

AMOUNTS = weekly_amounts(START, GOAL)


class SavingsService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    async def current(self) -> SavingsChallenge | None:
        row = await self._row()
        return None if row is None else await self._view(row)

    async def start(self, data: SavingsStart) -> SavingsChallenge:
        if await self._row() is not None:
            raise invalid("The challenge has already started")
        row = SavingsChallengeRow(
            user_id=self.user_id, start_date=week_start(data.start_date or self.today)
        )
        self.session.add(row)
        await self.session.flush()
        return challenge_view(row, {}, self.today)

    async def reset(self) -> None:
        """Delete the challenge and its ticks, to start again."""
        await self.session.delete(await self._existing())
        await self.session.flush()

    async def mark(self, week: int) -> SavingsChallenge:
        """Tick a week (any week, in any order). Ticking it again changes nothing."""
        row = await self._existing()
        await self.session.execute(
            insert(SavingsDepositRow)
            .values(user_id=self.user_id, challenge_id=row.id, week=week, saved_on=self.today)
            .on_conflict_do_nothing(constraint="savings_week_once")
        )
        return await self._view(row)

    async def unmark(self, week: int) -> SavingsChallenge:
        row = await self._existing()
        await self.session.execute(
            delete(SavingsDepositRow).where(
                SavingsDepositRow.user_id == self.user_id,
                SavingsDepositRow.challenge_id == row.id,
                SavingsDepositRow.week == week,
            )
        )
        return await self._view(row)

    async def _row(self) -> SavingsChallengeRow | None:
        return await self.session.scalar(
            select(SavingsChallengeRow).where(SavingsChallengeRow.user_id == self.user_id)
        )

    async def _existing(self) -> SavingsChallengeRow:
        if (row := await self._row()) is None:
            raise not_found("Challenge")
        return row

    async def _view(self, row: SavingsChallengeRow) -> SavingsChallenge:
        rows = await self.session.execute(
            select(SavingsDepositRow.week, SavingsDepositRow.saved_on).where(
                SavingsDepositRow.user_id == self.user_id,
                SavingsDepositRow.challenge_id == row.id,
            )
        )
        return challenge_view(row, {week: day for week, day in rows}, self.today)


def challenge_view(
    row: SavingsChallengeRow, saved: dict[int, date], today: date
) -> SavingsChallenge:
    """Everything the page and the reminder need, worked out in one place.

    Being on track means as many boxes ticked as weeks begun, whichever boxes they are.
    """
    now = week_number(row.start_date, today)
    begun = min(max(now, 0), WEEKS)
    open_weeks = [n for n in range(1, WEEKS + 1) if n not in saved]
    owed = min(max(begun - len(saved), 0), len(open_weeks))
    weeks = []
    for n in range(1, WEEKS + 1):
        sunday = row.start_date + timedelta(weeks=n - 1)
        weeks.append(
            SavingsWeek(
                week=n,
                amount=AMOUNTS[n - 1],
                starts_on=sunday,
                due_on=sunday + timedelta(days=6),
                saved_on=saved.get(n),
            )
        )
    return SavingsChallenge(
        title=TITLE,
        start_amount=START,
        goal_amount=GOAL,
        start_date=row.start_date,
        end_date=weeks[-1].due_on,
        current_week=now if 1 <= now <= WEEKS else None,
        saved=sum(AMOUNTS[n - 1] for n in saved),
        weeks_saved=len(saved),
        weeks_owed=owed,
        owed_amount=sum(AMOUNTS[n - 1] for n in open_weeks[:owed]),
        next_week=open_weeks[0] if open_weeks else None,
        weeks=weeks,
    )
