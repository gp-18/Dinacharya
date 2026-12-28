"""Payments that look like a subscription but aren't a bill yet (SPEC 3.10)."""

import re
from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import date
from itertools import pairwise
from uuid import UUID

from dateutil.relativedelta import relativedelta
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.money import maths
from app.money.models import BillRow, TransactionRow
from app.money.schemas import Subscription

MONTHS = 3  # in a row
LOOKBACK_MONTHS = 6
DAY_DRIFT = 4  # the charge may land a few days either way (weekends, short months)
PRICE_DRIFT = 1.35  # the highest amount over the lowest: allows a price rise


def merchant_key(name: str) -> str:
    """ "NETFLIX.COM 8812" and "Netflix com" are one merchant."""
    return re.sub(r"[\d\W_]+", " ", name.lower()).strip()


def _steady(days: Sequence[date]) -> bool:
    """Each payment about a month after the one before."""
    return all(
        abs((b - (a + relativedelta(months=1))).days) <= DAY_DRIFT for a, b in pairwise(days)
    )


def detect(
    rows: Iterable[TransactionRow], bill_titles: Iterable[str], today: date
) -> list[Subscription]:
    groups: dict[str, list[TransactionRow]] = defaultdict(list)
    for r in rows:
        if key := merchant_key(r.merchant):
            groups[key].append(r)
    titles = [t for t in map(merchant_key, bill_titles) if t]
    out = []
    for key, all_paid in groups.items():
        if any(key in t or t in key for t in titles):
            continue
        paid = sorted(all_paid, key=lambda r: r.date)
        last = paid[-MONTHS:]
        # One payment a month: a shop visited every week isn't a subscription.
        recent = [r for r in paid if r.date >= last[0].date]
        if len(last) < MONTHS or len(recent) != MONTHS or not _steady([r.date for r in last]):
            continue
        amounts = [r.amount for r in last]
        if float(max(amounts)) > float(min(amounts)) * PRICE_DRIFT:
            continue
        due = last[-1].date + relativedelta(months=1)
        if (today - due).days > DAY_DRIFT:
            continue  # it stopped
        run = MONTHS
        while run < len(paid) and _steady([r.date for r in paid[-run - 1 :]]):
            run += 1
        out.append(
            Subscription(
                key=key,
                merchant=last[-1].merchant.strip(),
                amount=last[-1].amount,
                months=run,
                next_due=max(due, today),
                account_id=last[-1].account_id,
                category_id=last[-1].category_id,
            )
        )
    return sorted(out, key=lambda s: -s.amount)


async def find_subscriptions(
    session: AsyncSession, user_id: UUID, today: date
) -> list[Subscription]:
    since = maths.add_months(maths.month_start(today), -LOOKBACK_MONTHS)
    rows = await session.scalars(
        select(TransactionRow).where(
            TransactionRow.user_id == user_id,
            TransactionRow.kind == "expense",
            TransactionRow.bill_id.is_(None),
            TransactionRow.merchant != "",
            TransactionRow.date >= since,
            TransactionRow.date <= today,
        )
    )
    titles = await session.scalars(select(BillRow.title).where(BillRow.user_id == user_id))
    return detect(rows.all(), titles.all(), today)
