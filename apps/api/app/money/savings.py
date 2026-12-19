"""Savings jars and split bills (SPEC 3.10)."""

from collections import defaultdict
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import Owned
from app.core.errors import invalid
from app.goals.models import GoalLogRow, GoalRow
from app.money.models import JarMoveRow, JarRow, SplitRow, SplitShareRow, TransactionRow
from app.money.schemas import (
    Balance,
    Jar,
    JarCreate,
    JarMove,
    JarUpdate,
    Share,
    Split,
    SplitCreate,
    SplitsOverview,
)
from app.people.models import PersonRow
from app.trips.models import TripRow


class JarService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, JarRow, "Jar")

    async def saved(self) -> dict[UUID, Decimal]:
        rows = await self.session.execute(
            select(JarMoveRow.jar_id, func.sum(JarMoveRow.amount))
            .where(JarMoveRow.user_id == self.user_id)
            .group_by(JarMoveRow.jar_id)
        )
        return {j: Decimal(v or 0) for j, v in rows}

    async def list(self) -> list[Jar]:
        saved = await self.saved()
        return [
            _jar(r, saved.get(r.id, Decimal(0)))
            for r in await self.rows.all(order_by=[JarRow.archived])
        ]

    async def get(self, jar_id: UUID) -> Jar:
        row = await self.rows.get(jar_id)
        return _jar(row, (await self.saved()).get(row.id, Decimal(0)))

    async def create(self, data: JarCreate) -> Jar:
        await self._check_links(data.goal_id, data.trip_id)
        row = await self.rows.add(**data.model_dump())
        return _jar(row, Decimal(0))

    async def update(self, jar_id: UUID, data: JarUpdate) -> Jar:
        changes = data.model_dump(exclude_unset=True)
        await self._check_links(changes.get("goal_id"), changes.get("trip_id"))
        await self.rows.patch(jar_id, changes, {"name", "target", "archived"})
        return await self.get(jar_id)

    async def delete(self, jar_id: UUID) -> None:
        await self.rows.delete(jar_id)

    async def move(self, jar_id: UUID, data: JarMove, today: date) -> Jar:
        """Put money in or take it out. Money put into a goal's jar counts for the goal."""
        if data.amount == 0:
            raise invalid("Enter an amount")
        jar = await self.get(jar_id)
        if jar.saved + data.amount < 0:
            raise invalid("The jar doesn't have that much")
        day = data.date or today
        self.session.add(
            JarMoveRow(
                user_id=self.user_id, jar_id=jar_id, amount=data.amount, date=day, note=data.note
            )
        )
        if jar.goal_id and data.amount > 0:
            self.session.add(
                GoalLogRow(
                    user_id=self.user_id,
                    goal_id=jar.goal_id,
                    date=day,
                    value=data.amount,
                    source="transaction",
                )
            )
        await self.session.flush()
        return await self.get(jar_id)

    async def _check_links(self, goal_id: UUID | None, trip_id: UUID | None) -> None:
        if goal_id:
            await Owned(self.session, self.user_id, GoalRow, "Goal").get(goal_id)
        if trip_id:
            await Owned(self.session, self.user_id, TripRow, "Trip").get(trip_id)


def _jar(row: JarRow, saved: Decimal) -> Jar:
    return Jar(
        id=row.id,
        name=row.name,
        target=row.target,
        saved=saved,
        goal_id=row.goal_id,
        trip_id=row.trip_id,
        archived=row.archived,
    )


class SplitService:
    def __init__(self, session: AsyncSession, user_id: UUID) -> None:
        self.session = session
        self.user_id = user_id
        self.rows = Owned(session, user_id, SplitRow, "Split")

    async def person(self, name: str) -> PersonRow:
        clean = " ".join(name.split())
        row = await self.session.scalar(
            select(PersonRow).where(
                PersonRow.user_id == self.user_id, func.lower(PersonRow.name) == clean.lower()
            )
        )
        if row is None:
            row = PersonRow(user_id=self.user_id, name=clean[:80])
            self.session.add(row)
            await self.session.flush()
        return row

    async def create(self, data: SplitCreate, today: date) -> Split:
        if data.transaction_id:
            await Owned(self.session, self.user_id, TransactionRow, "Entry").get(
                data.transaction_id
            )
        split = SplitRow(
            user_id=self.user_id,
            title=data.title,
            date=data.date or today,
            transaction_id=data.transaction_id,
        )
        self.session.add(split)
        await self.session.flush()
        for share in data.shares:
            person = await self.person(share.person)
            self.session.add(
                SplitShareRow(
                    user_id=self.user_id,
                    split_id=split.id,
                    person_id=person.id,
                    amount=share.amount,
                    owed_by=share.owed_by,
                )
            )
        await self.session.flush()
        return next(s for s in (await self.overview()).splits if s.id == split.id)

    async def delete(self, split_id: UUID) -> None:
        await self.rows.delete(split_id)

    async def settle(self, person_id: UUID, today: date) -> SplitsOverview:
        """Settle up with someone: every open share with them is closed."""
        await Owned(self.session, self.user_id, PersonRow, "Person").get(person_id)
        await self.session.execute(
            update(SplitShareRow)
            .where(
                SplitShareRow.user_id == self.user_id,
                SplitShareRow.person_id == person_id,
                SplitShareRow.settled_on.is_(None),
            )
            .values(settled_on=today)
        )
        return await self.overview()

    async def overview(self) -> SplitsOverview:
        rows = await self.session.execute(
            select(SplitShareRow, PersonRow.name)
            .join(PersonRow, PersonRow.id == SplitShareRow.person_id)
            .where(SplitShareRow.user_id == self.user_id)
            .order_by(SplitShareRow.created_at)
        )
        shares: dict[UUID, list[Share]] = defaultdict(list)
        net: dict[UUID, Decimal] = defaultdict(Decimal)
        names: dict[UUID, str] = {}
        for share, name in rows:
            shares[share.split_id].append(
                Share(
                    id=share.id,
                    person_id=share.person_id,
                    person=name,
                    amount=share.amount,
                    owed_by=share.owed_by,
                    settled_on=share.settled_on,
                )
            )
            if share.settled_on is None:
                names[share.person_id] = name
                net[share.person_id] += share.amount if share.owed_by == "them" else -share.amount
        splits = [
            Split(
                id=s.id,
                title=s.title,
                date=s.date,
                transaction_id=s.transaction_id,
                shares=shares[s.id],
            )
            for s in await self.rows.all(order_by=[SplitRow.date.desc()])
        ]
        people = sorted(
            (Balance(person_id=p, person=names[p], net=v) for p, v in net.items() if v != 0),
            key=lambda b: -abs(b.net),
        )
        return SplitsOverview(
            owed_to_you=sum((b.net for b in people if b.net > 0), Decimal(0)),
            you_owe=-sum((b.net for b in people if b.net < 0), Decimal(0)),
            people=people,
            splits=splits,
        )
