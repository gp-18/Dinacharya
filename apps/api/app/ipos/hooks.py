"""IPO reminders (SPEC 3.17, 9) for each IPO you applied to: the UPI mandate on the
closing day, the allotment, and the listing morning."""

from datetime import date, datetime, time

from sqlalchemy import select

from app.ipos.models import IpoApplicationRow
from app.ipos.parse import median
from app.ipos.schemas import Ipo
from app.ipos.service import FeedService, find
from app.reminders.registry import Due, Tick, reminder_source

MANDATE_AT = time(15, 30)  # UPI mandates must be approved by 5 pm on the closing day
ALLOTMENT_AT = time(18, 0)
LISTING_AT = time(9, 30)  # trading in new listings starts at 10 am
URL = "/investments?view=applications"


def _price(value: float) -> str:
    return f"₹{value:,.2f}".removesuffix(".00")


def due_today(ipo: Ipo, status: str, today: date) -> list[tuple[time, str, str]]:
    """(when, title, body) for what falls today for one application."""
    out: list[tuple[time, str, str]] = []
    if status == "applied" and ipo.close == today:
        out.append(
            (
                MANDATE_AT,
                f"{ipo.name} closes today",
                "Approve the UPI mandate by 5 pm if you haven't yet.",
            )
        )
    if status == "applied" and ipo.allot == today:
        out.append(
            (
                ALLOTMENT_AT,
                f"{ipo.name}: allotment is out",
                "Check if you got shares, then mark it in Investments.",
            )
        )
    if status in ("applied", "allotted") and ipo.listing == today:
        gmp = median([q.gmp for q in ipo.quotes])
        hint = f" GMP points to about {_price(ipo.high + gmp)}." if gmp is not None else ""
        out.append(
            (
                LISTING_AT,
                f"{ipo.name} lists at 10 am",
                f"Your selling plan is ready in Investments.{hint}",
            )
        )
    return out


@reminder_source
async def ipo_reminders(tick: Tick) -> list[Due]:
    rows = (
        await tick.session.execute(
            select(
                IpoApplicationRow.id, IpoApplicationRow.ipo_name, IpoApplicationRow.status
            ).where(
                IpoApplicationRow.user_id == tick.user_id,
                IpoApplicationRow.status.in_(("applied", "allotted")),
            )
        )
    ).all()
    if not rows:
        return []
    ipos = (await FeedService(tick.session).read()).ipos
    today = tick.hi.astimezone(tick.tz).date()
    out: list[Due] = []
    for application_id, name, status in rows:
        if (ipo := find(ipos, name)) is None:
            continue
        for at, title, body in due_today(ipo, status, today):
            out.append(
                Due(
                    source="ipo",
                    source_id=application_id,
                    occurrence=datetime.combine(today, at, tick.tz),
                    offset=0,
                    title=title,
                    body=body,
                    url=URL,
                )
            )
    return out
