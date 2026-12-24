"""The IPO feed (shared, refreshed by cron) and each person's applications (SPEC 3.17)."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid, not_found
from app.ipos.models import FEED_ID, IpoApplicationRow, IpoFeedRow
from app.ipos.parse import same
from app.ipos.schemas import (
    Ipo,
    IpoApplication,
    IpoApplicationCreate,
    IpoApplicationUpdate,
    IpoFeed,
    IpoUpdateResult,
)
from app.ipos.update import Get, update

REFRESH_AFTER = timedelta(minutes=30)  # a manual refresh before this just returns the feed


def min_lots(ipo: Ipo) -> int:
    """The smallest retail bid: 1 lot on the mainboard, 2 lots for SME."""
    return 2 if ipo.segment == "SME" else 1


def find(ipos: list[Ipo], name: str) -> Ipo | None:
    return next((i for i in ipos if i.name == name), None) or next(
        (i for i in ipos if same(i.name, name)), None
    )


class FeedService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def read(self) -> IpoFeed:
        row = await self.session.get(IpoFeedRow, FEED_ID)
        if row is None:
            return IpoFeed(updated=None, failed=[], ipos=[])
        return IpoFeed(
            updated=row.updated_at,
            failed=row.failed,
            ipos=[Ipo.model_validate(i) for i in row.ipos],
        )

    async def update(self, get: Get, now: datetime | None = None) -> IpoUpdateResult:
        """Fetch the sites and save the result. Keeps the old feed when no site answers."""
        feed = await self.read()
        result = await update(feed.ipos, get, now)
        failed = [source for source, _ in result.failed]
        if result.ok:
            values = {
                "ipos": [i.model_dump(mode="json") for i in result.ipos],
                "failed": failed,
                "updated_at": datetime.now(UTC),
            }
            await self.session.execute(
                insert(IpoFeedRow)
                .values(id=FEED_ID, **values)
                .on_conflict_do_update(index_elements=[IpoFeedRow.id], set_=values)
            )
        return IpoUpdateResult(ok=result.ok, ipos=len(result.ipos), failed=failed)

    async def refresh(self, get: Get) -> IpoFeed:
        """A refresh asked for from the page: at most every half hour."""
        feed = await self.read()
        if feed.updated is None or datetime.now(UTC) - feed.updated >= REFRESH_AFTER:
            await self.update(get)
            feed = await self.read()
        return feed


def application_view(row: IpoApplicationRow) -> IpoApplication:
    profit = None
    if row.status == "sold" and row.sold_price is not None and row.shares is not None:
        profit = (row.sold_price - row.price) * row.shares
    return IpoApplication(
        id=row.id,
        ipo_name=row.ipo_name,
        segment="SME" if row.segment == "SME" else "Mainboard",
        lots=row.lots,
        price=row.price,
        amount=row.amount,
        status=row.status,  # the database check keeps it to Status
        shares=row.shares,
        open_price=row.open_price,
        sold_price=row.sold_price,
        sold_on=row.sold_on,
        profit=profit,
        created_at=row.created_at,
    )


class ApplicationService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today

    async def list(self) -> list[IpoApplication]:
        rows = await self.session.scalars(
            select(IpoApplicationRow)
            .where(IpoApplicationRow.user_id == self.user_id)
            .order_by(IpoApplicationRow.created_at.desc())
        )
        return [application_view(r) for r in rows]

    async def create(self, data: IpoApplicationCreate) -> IpoApplication:
        """Record a bid at the IPO price. The price, lot and segment come from the feed."""
        ipo = find((await FeedService(self.session).read()).ipos, data.ipo_name)
        if ipo is None:
            raise not_found("IPO")
        if ipo.lot is None:
            raise invalid("The lot size isn't announced yet")
        if data.lots < min_lots(ipo):
            raise invalid(f"The smallest bid for this IPO is {min_lots(ipo)} lots")
        price = Decimal(str(ipo.high))
        row = IpoApplicationRow(
            user_id=self.user_id,
            ipo_name=ipo.name,
            segment=ipo.segment,
            lots=data.lots,
            price=price,
            amount=price * ipo.lot * data.lots,
            status="applied",
        )
        existing = await self.session.scalar(
            select(IpoApplicationRow.id).where(
                IpoApplicationRow.user_id == self.user_id, IpoApplicationRow.ipo_name == ipo.name
            )
        )
        if existing is not None:
            raise invalid("You've already marked this IPO as applied")
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row)
        return application_view(row)

    async def change(self, application_id: UUID, data: IpoApplicationUpdate) -> IpoApplication:
        row = await self._row(application_id)
        for name in data.model_fields_set:
            setattr(row, name, getattr(data, name))
        if row.status == "applied":
            row.shares = row.sold_price = row.sold_on = None
        elif row.status == "not_allotted":
            row.shares = row.open_price = row.sold_price = row.sold_on = None
        elif not row.shares:
            raise invalid("Say how many shares you got")
        if row.status == "sold":
            if row.sold_price is None:
                raise invalid("Say the price you sold at")
            row.sold_on = row.sold_on or self.today
        elif row.status == "allotted":
            row.sold_price = row.sold_on = None
        await self.session.flush()
        await self.session.refresh(row)
        return application_view(row)

    async def delete(self, application_id: UUID) -> None:
        await self.session.delete(await self._row(application_id))
        await self.session.flush()

    async def _row(self, application_id: UUID) -> IpoApplicationRow:
        row = await self.session.scalar(
            select(IpoApplicationRow).where(
                IpoApplicationRow.id == application_id,
                IpoApplicationRow.user_id == self.user_id,
            )
        )
        if row is None:
            raise not_found("Application")
        return row
