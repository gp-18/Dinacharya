"""A category at 80% of its monthly limit, and again when the limit is used up."""

from decimal import Decimal
from uuid import UUID, uuid5

from sqlalchemy import select

from app.money import maths
from app.money.models import CategoryRow
from app.money.summary import by_category
from app.reminders.models import NotificationLogRow
from app.reminders.registry import Due, Tick, reminder_source

WARN_AT = 80
FULL = 100


def crossed(spent: Decimal, limit: Decimal) -> int | None:
    """The highest mark passed: 100, 80 or none."""
    if limit <= 0:
        return None
    share = spent * 100 / limit
    return FULL if share >= FULL else WARN_AT if share >= WARN_AT else None


def _rupees(value: Decimal) -> str:
    return f"₹{value:,.0f}"


@reminder_source
async def limit_alerts(tick: Tick) -> list[Due]:
    has_limit = await tick.session.scalar(
        select(CategoryRow.id)
        .where(CategoryRow.user_id == tick.user_id, CategoryRow.monthly_limit > 0)
        .limit(1)
    )
    if has_limit is None:
        return []
    today = tick.hi.astimezone(tick.tz).date()
    start, end = maths.month_start(today), maths.month_end(today)

    def key(category_id: UUID, mark: int) -> UUID:
        return uuid5(category_id, f"{start:%Y-%m}:{mark}")

    found = [
        (c.category_id, c, mark)
        for c in await by_category(tick.session, tick.user_id, start, end)
        if c.category_id and c.limit and (mark := crossed(c.spent, c.limit))
    ]
    if not found:
        return []
    # Each mark goes out once a month, and 80% stays quiet once the limit alert has gone.
    sent = set(
        await tick.session.scalars(
            select(NotificationLogRow.source_id).where(
                NotificationLogRow.user_id == tick.user_id,
                NotificationLogRow.source == "limit",
                NotificationLogRow.source_id.in_(
                    [key(cid, m) for cid, _, _ in found for m in (WARN_AT, FULL)]
                ),
            )
        )
    )
    days = (end - today).days
    left = f"with {days} day{'' if days == 1 else 's'} to go" if days else "on the last day"
    out = []
    for category_id, c, mark in found:
        if key(category_id, mark) in sent or key(category_id, FULL) in sent:
            continue
        assert c.limit is not None  # noqa: S101  (filtered above)
        share = int(c.spent * 100 / c.limit)
        over = c.spent > c.limit
        out.append(
            Due(
                source="limit",
                source_id=key(category_id, mark),
                occurrence=tick.hi,
                offset=0,
                title=f"{c.name} is over its limit" if over else f"{c.name}: {share}% used",
                body=f"{_rupees(c.spent)} of {_rupees(c.limit)} this month, {left}.",
                url="/money",
                snoozable=False,
            )
        )
    return out
