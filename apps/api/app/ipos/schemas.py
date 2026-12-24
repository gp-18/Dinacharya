"""IPOs and the grey market (SPEC 3.17): the shared feed and your own applications."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator

from app.core.schemas import Amount, Schema

Segment = Literal["SME", "Mainboard"]
Status = Literal["applied", "allotted", "not_allotted", "sold"]


class IpoQuote(Schema):
    source: str = Field(description="The site the figure came from, e.g. ipomaster")
    gmp: float = Field(description="Grey market premium in rupees; can be 0 or below")
    at: str = Field(description="When the site last changed it, 'YYYY-MM-DD HH:MM' in IST")


class IpoSubscription(Schema):
    total: float | None = Field(default=None, description="Times subscribed, all categories")
    retail: float | None = Field(default=None, description="Times subscribed, retail/individual")
    lots: int | None = Field(default=None, description="Retail applicants who can get shares")
    apps: int | None = Field(default=None, description="Retail applications so far")
    at: str = Field(description="When the figures were last updated, IST")


class IpoHistoryPoint(Schema):
    date: date
    gmp: float = Field(description="The median GMP that day")


class Ipo(Schema):
    """One IPO as the sites show it. Missing figures stay null: nothing is estimated."""

    name: str
    segment: Segment
    exchange: str = Field(description="NSE/BSE, NSE, BSE or empty when no site says")
    open: date
    close: date
    allot: date | None = None
    listing: date | None = None
    low: float = Field(description="Lower end of the price band")
    high: float = Field(description="Upper end of the price band (the IPO price)")
    lot: int | None = Field(default=None, description="Shares in one lot")
    size: float | None = Field(default=None, description="Total issue size in crore rupees")
    slug: str | None = Field(default=None, description="The IPO's page name on ipomaster")
    check: str | None = Field(default=None, description="The registrar's allotment page (https)")
    sub: IpoSubscription | None = None
    quotes: list[IpoQuote] = Field(default_factory=list)
    history: list[IpoHistoryPoint] = Field(default_factory=list)

    @field_validator("check")
    @classmethod
    def https_only(cls, value: str | None) -> str | None:
        return value if value and value.startswith("https://") else None


class IpoFeed(Schema):
    updated: datetime | None = Field(description="When the last good update finished; null before")
    failed: list[str] = Field(description="Sites or pages that failed in that update")
    ipos: list[Ipo]


class IpoUpdateResult(Schema):
    ok: bool = Field(description="False when no site gave a GMP; the old figures are kept")
    ipos: int
    failed: list[str]


class IpoApplicationCreate(Schema):
    ipo_name: str = Field(min_length=1, max_length=120)
    lots: int = Field(ge=1, le=500)


class IpoApplicationUpdate(Schema):
    status: Status | None = None
    shares: int | None = Field(default=None, ge=0, le=10_000_000)
    open_price: Amount | None = Field(default=None, gt=0, description="Listing-day opening price")
    sold_price: Amount | None = Field(default=None, gt=0)
    sold_on: date | None = None


class IpoApplication(Schema):
    id: UUID
    ipo_name: str
    segment: Segment
    lots: int
    price: Amount = Field(description="The IPO price per share when you applied")
    amount: Amount = Field(description="Money blocked by the bid")
    status: Status
    shares: int | None = Field(description="Shares allotted")
    open_price: Amount | None
    sold_price: Amount | None
    sold_on: date | None
    profit: Amount | None = Field(description="(sold price - IPO price) x shares, once sold")
    created_at: datetime
