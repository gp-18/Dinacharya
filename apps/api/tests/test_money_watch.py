"""Limit alerts at 80% and 100%, and payments that look like subscriptions."""

import datetime as dt
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient

from app.core import db
from app.money.limits import crossed, limit_alerts
from app.money.models import TransactionRow
from app.money.subscriptions import detect
from app.reminders.models import NotificationLogRow
from tests.conftest import TODAY, NewUser
from tests.test_money import post, setup
from tests.test_nudges import IST, run
from tests.test_reminders import user_id

D = Decimal


def test_crossed() -> None:
    assert crossed(D(799), D(1000)) is None
    assert crossed(D(800), D(1000)) == 80
    assert crossed(D(1000), D(1000)) == 100
    assert crossed(D(5), D(0)) is None


def paid(merchant: str, *payments: tuple[str, int]) -> list[TransactionRow]:
    return [
        TransactionRow(
            kind="expense",
            merchant=merchant,
            amount=D(amount),
            date=dt.date.fromisoformat(day),
            account_id=uuid4(),
        )
        for day, amount in payments
    ]


def test_only_steady_monthly_payments_are_subscriptions() -> None:
    netflix = paid(
        "NETFLIX.COM 8812", ("2026-09-06", 499), ("2026-10-05", 499), ("2026-11-05", 649)
    ) + paid("Netflix com", ("2026-12-07", 649))
    weekly = paid("Big Bazaar", *[(f"2026-{m}-{d}", 900) for m in (10, 11, 12) for d in (10, 17)])
    uneven = paid("Fuel", ("2026-10-03", 500), ("2026-11-03", 1500), ("2026-12-03", 700))
    stopped = paid("Gym", ("2026-07-01", 999), ("2026-08-01", 999), ("2026-09-01", 999))
    young = paid("Spotify", ("2026-11-10", 119), ("2026-12-10", 119))
    billed = paid("Jio Fiber", ("2026-10-02", 999), ("2026-11-02", 999), ("2026-12-02", 999))
    rows = netflix + weekly + uneven + stopped + young + billed
    [found] = detect(rows, ["Jio Fiber internet"], TODAY)
    assert (found.merchant, found.amount, found.months) == ("Netflix com", D(649), 4)
    assert found.next_due == dt.date(2027, 1, 7)
    assert {s.key for s in detect(rows, [], TODAY)} == {"netflix com", "jio fiber"}


@pytest.mark.anyio
async def test_a_found_subscription_leaves_once_it_is_a_bill(
    client: AsyncClient, new_user: NewUser
) -> None:
    me, other = await new_user(), await new_user()
    ids = await setup(client, me)
    for day in ("2026-10-05", "2026-11-05", "2026-12-05"):
        entry = {"kind": "expense", "amount": 499, "merchant": "Netflix", "date": day}
        await post(client, me, "/entries", {**entry, "account_id": ids["bank"]})
    url = "/api/money/subscriptions"
    [sub] = (await client.get(url, headers=me)).json()
    assert (sub["merchant"], sub["next_due"]) == ("Netflix", "2027-01-05")
    assert (await client.get(url, headers=other)).json() == []
    bill = {"title": "Netflix", "amount": 499, "start_date": sub["next_due"]}
    await post(client, me, "/bills", bill)
    assert (await client.get(url, headers=me)).json() == []


@pytest.mark.anyio
async def test_limit_alerts_go_out_once_per_mark(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    now = dt.datetime(2026, 12, 19, 13, 0, tzinfo=IST)

    async def spend(amount: int) -> None:
        body: dict[str, Any] = {"kind": "expense", "amount": amount, "date": str(TODAY)}
        await post(
            client,
            me,
            "/entries",
            {**body, "account_id": ids["bank"], "category_id": ids["Food"], "merchant": "Cafe"},
        )

    async def log(source_id: Any) -> None:
        async with db.get_sessionmaker()() as s, s.begin():
            s.add(
                NotificationLogRow(
                    user_id=user_id(me),
                    source="limit",
                    source_id=source_id,
                    occurrence=now,
                    offset_min=0,
                )
            )

    await client.patch(
        f"/api/money/categories/{ids['Food']}", headers=me, json={"monthly_limit": 1000}
    )
    await spend(700)
    assert await run(me, client, limit_alerts, now) == []
    await spend(150)
    [warn] = await run(me, client, limit_alerts, now)
    assert (warn.title, warn.body) == (
        "Food: 85% used",
        "₹850 of ₹1,000 this month, with 12 days to go.",
    )
    await log(warn.source_id)
    assert await run(me, client, limit_alerts, now) == []
    await spend(300)
    [over] = await run(me, client, limit_alerts, now)
    assert over.title == "Food is over its limit" and over.source_id != warn.source_id
    await log(over.source_id)
    assert await run(me, client, limit_alerts, now) == []
