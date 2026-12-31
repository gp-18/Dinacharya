"""Phase 7: Money (SPEC 3.10)."""

import json
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import uuid4

import jwt
import pytest
from httpx import AsyncClient

from app.core import db
from app.money import maths
from app.money.hooks import month_text
from app.money.importer import guess_mapping, parse_amount, parse_date, parse_rows, row_hash
from app.money.schemas import ImportMapping
from tests.conftest import TODAY, Headers, NewUser

D = Decimal


# ---------- budget maths ----------


def test_days_left_and_safe_to_spend() -> None:
    dec = date(2026, 12, 1)
    assert maths.days_left(dec, TODAY) == 13  # 19..31 counting today
    assert maths.days_left(dec, date(2027, 1, 2)) == 0
    assert maths.days_left(dec, date(2026, 11, 20)) == 31
    assert maths.safe_per_day(D(25000), D(14860), 12) == D("845.00")
    assert maths.safe_per_day(D(1000), D(2000), 5) == D(0)
    assert maths.safe_per_day(D(1000), D(0), 0) == D(0)
    assert maths.daily_budget(D(31000), dec) == D("1000.00")


def test_saved_percent_and_prorated_budget() -> None:
    assert maths.saved_percent(D(53200), D(14860)) == 72
    assert maths.saved_percent(D(0), D(100)) is None
    # A week across two months takes each month's daily share.
    assert maths.prorated(D(31000), date(2026, 12, 28), date(2027, 1, 3)) == D("7000.00")
    assert maths.prorated(D(28000), date(2027, 2, 1), date(2027, 2, 28)) == D("28000.00")
    assert maths.add_months(date(2026, 12, 1), -5) == date(2026, 7, 1)


# ---------- import parsing ----------


def test_parse_amounts() -> None:
    assert parse_amount("1,450.00") == D("1450.00")
    assert parse_amount("₹ 340") == D(340)
    assert parse_amount("(250.00)") == D("-250.00")
    assert parse_amount("-90") == D(-90)
    assert parse_amount("1,200 Cr") == D(1200)
    assert parse_amount("75 Dr") == D(-75)
    assert parse_amount("") is None
    assert parse_amount("n/a") is None


def test_parse_dates() -> None:
    assert parse_date("2026-12-19") == date(2026, 12, 19)
    assert parse_date("19/12/2026") == date(2026, 12, 19)
    assert parse_date("05/12/26") == date(2026, 12, 5)  # day first by default
    assert parse_date("05/12/26", "mdy") == date(2026, 5, 12)
    assert parse_date("12/31/2026") == date(2026, 12, 31)  # can't be day-first
    assert parse_date("19 Dec 2026") == date(2026, 12, 19)
    assert parse_date("19-Dec-26") == date(2026, 12, 19)
    assert parse_date("hello") is None


def test_guess_mapping_and_rows() -> None:
    m = guess_mapping(["Txn Date", "Narration", "Withdrawal Amt", "Deposit Amt", "Balance"])
    assert (m.date, m.description, m.debit, m.credit, m.amount) == (0, 1, 2, 3, None)
    rows, skipped = parse_rows(
        [
            ["19/12/2026", "SWIGGY", "340", ""],
            ["18/12/2026", "SALARY", "", "52,000"],
            ["", "total", "", ""],
        ],
        m,
    )
    assert [(r.amount, r.description) for r in rows] == [(D(-340), "SWIGGY"), (D(52000), "SALARY")]
    assert skipped == 1
    # An expense app's export: one amount column, never negative -> all spending.
    m2 = ImportMapping(date=0, description=1, amount=2)
    rows2, _ = parse_rows([["2026-12-01", "Tea", "20"], ["2026-12-02", "Bus", "30"]], m2)
    assert all(r.amount < 0 for r in rows2)


def test_row_hash_is_stable_and_counts_twins() -> None:
    a = uuid4()
    one = row_hash(a, TODAY, D(-20), "  chai  stall ", 1)
    assert one == row_hash(a, TODAY, D(-20), "CHAI STALL", 1)
    assert one != row_hash(a, TODAY, D(-20), "CHAI STALL", 2)
    assert one != row_hash(uuid4(), TODAY, D(-20), "CHAI STALL", 1)


# ---------- API ----------


async def post(
    client: AsyncClient, me: Headers, path: str, body: dict[str, Any], code: int = 201
) -> Any:
    response = await client.post(f"/api/money{path}", json=body, headers=me)
    assert response.status_code == code, response.text
    return response.json()


async def setup(client: AsyncClient, me: Headers) -> dict[str, Any]:
    bank = await post(client, me, "/accounts", {"name": "Union Bank", "opening_balance": 28000})
    cash = await post(
        client, me, "/accounts", {"name": "Cash", "kind": "cash", "opening_balance": 1500}
    )
    cats = (await client.get("/api/money/categories", headers=me)).json()
    by = {c["name"]: c["id"] for c in cats}
    return {"bank": bank["id"], "cash": cash["id"], **by}


@pytest.mark.anyio
async def test_balances_with_transfers_and_privacy(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    ids = await setup(client, me)
    day = str(TODAY)
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "expense",
            "amount": 340,
            "account_id": ids["bank"],
            "category_id": ids["Food"],
            "date": day,
        },
    )
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "income",
            "amount": 52000,
            "account_id": ids["bank"],
            "category_id": ids["Salary"],
            "date": day,
        },
    )
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "transfer",
            "amount": 2000,
            "account_id": ids["bank"],
            "to_account_id": ids["cash"],
            "date": day,
        },
    )
    accounts = {a["name"]: a for a in (await client.get("/api/money/accounts", headers=me)).json()}
    assert accounts["Union Bank"]["balance"] == 28000 - 340 + 52000 - 2000
    assert accounts["Cash"]["balance"] == 1500 + 2000
    assert accounts["Union Bank"]["entries"] == 3

    # Bad shapes are refused.
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "transfer",
            "amount": 5,
            "account_id": ids["bank"],
            "to_account_id": ids["bank"],
            "date": day,
        },
        422,
    )
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "expense",
            "amount": 5,
            "account_id": ids["bank"],
            "category_id": ids["Salary"],
            "date": day,
        },
        422,
    )
    await post(
        client,
        me,
        "/entries",
        {"kind": "expense", "amount": 0, "account_id": ids["bank"], "date": day},
        422,
    )
    # Someone else's account is not found, and they see nothing.
    await post(
        client,
        other,
        "/entries",
        {"kind": "expense", "amount": 5, "account_id": ids["bank"], "date": day},
        404,
    )
    assert (await client.get("/api/money/accounts", headers=other)).json() == []
    # An account with entries can't be deleted.
    assert (
        await client.delete(f"/api/money/accounts/{ids['bank']}", headers=me)
    ).status_code == 422


@pytest.mark.anyio
async def test_balances_carry_into_the_next_month(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    sbi = (await post(client, me, "/accounts", {"name": "SBI", "opening_balance": 5000}))["id"]
    cash = (await post(client, me, "/accounts", {"name": "Cash", "kind": "cash"}))["id"]

    async def entry(kind: str, amount: int, day: str, **more: Any) -> None:
        body = {"kind": kind, "amount": amount, "account_id": sbi, "date": day, **more}
        await post(client, me, "/entries", body)

    async def month(day: str) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
        s = (await client.get("/api/money/summary", params={"month": day}, headers=me)).json()
        by = {a.pop("account_id"): a for a in s["accounts"]}
        return s, by[sbi], by[cash]

    await entry("expense", 3500, "2026-12-31")
    await entry("transfer", 500, "2026-12-20", to_account_id=cash)
    await entry("income", 15000, "2027-01-01")

    dec, bank, wallet = await month("2026-12-01")
    assert bank == {
        "first_month": "2026-12-01",
        "brought_forward": 5000,
        "money_in": 0,
        "money_out": 4000,
        "closing": 1000,  # January's income isn't in it
    }
    assert (wallet["brought_forward"], wallet["money_in"], wallet["closing"]) == (0, 500, 500)
    assert (dec["brought_forward"], dec["total_balance"]) == (5000, 1500)

    jan, bank, wallet = await month("2027-01-15")
    assert (bank["brought_forward"], bank["money_in"], bank["closing"]) == (1000, 15000, 16000)
    assert (wallet["brought_forward"], wallet["closing"]) == (500, 500)
    assert (jan["brought_forward"], jan["total_balance"]) == (1500, 16500)
    assert (jan["income"], jan["expenses"]) == (15000, 0)

    # Before the account was added there is nothing to show...
    nov, bank, _ = await month("2026-11-01")
    assert (bank["first_month"], bank["closing"], nov["total_balance"]) == ("2026-12-01", 0, 0)
    # ...unless an older entry is added: then it opens in that month.
    await entry("expense", 200, "2026-11-10")
    _, bank, _ = await month("2026-11-01")
    assert (bank["first_month"], bank["brought_forward"], bank["closing"]) == (
        "2026-11-01",
        5000,
        4800,
    )
    assert (await month("2026-12-01"))[1]["brought_forward"] == 4800


@pytest.mark.anyio
async def test_summary_budget_and_filters(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    for amount, cat, merchant, day in [
        (340, "Food", "Lunch", TODAY),
        (1890, "Shopping", "Shoes", date(2026, 12, 17)),
        (90, "Transport", "Auto", TODAY),
    ]:
        await post(
            client,
            me,
            "/entries",
            {
                "kind": "expense",
                "amount": amount,
                "account_id": ids["bank"],
                "category_id": ids[cat],
                "merchant": merchant,
                "date": str(day),
            },
        )
    await post(
        client,
        me,
        "/entries",
        {"kind": "income", "amount": 53200, "account_id": ids["bank"], "date": "2026-12-01"},
    )
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "transfer",
            "amount": 2000,
            "account_id": ids["bank"],
            "to_account_id": ids["cash"],
            "date": str(TODAY),
        },
    )
    await client.patch(
        f"/api/money/categories/{ids['Food']}", json={"monthly_limit": 6000}, headers=me
    )

    s = (
        await client.put(
            "/api/money/budget", json={"month": "2026-12-01", "amount": 25000}, headers=me
        )
    ).json()
    assert s["expenses"] == 2320 and s["income"] == 53200  # transfers are neither
    assert s["today_spent"] == 430
    assert s["days_left"] == 13
    assert s["safe_per_day"] == round((25000 - 2320) / 13, 2)
    assert s["saved_percent"] == 96
    food = next(c for c in s["by_category"] if c["name"] == "Food")
    assert (food["spent"], food["limit"]) == (340, 6000)
    # The budget carries into later months.
    jan = (
        await client.get("/api/money/summary", params={"month": "2027-01-01"}, headers=me)
    ).json()
    assert jan["budget"] == 25000 and jan["expenses"] == 0

    page = (
        await client.get("/api/money/entries", params={"q": "sho", "min_amount": 100}, headers=me)
    ).json()
    assert [e["merchant"] for e in page["items"]] == ["Shoes"]
    page = (
        await client.get("/api/money/entries", params={"account_id": ids["cash"]}, headers=me)
    ).json()
    assert page["total"] == 1  # the transfer in

    report = (await client.get("/api/money/reports", headers=me)).json()
    assert len(report["daily"]) == 31 and len(report["months"]) == 6
    assert report["months"][-1]["expenses"] == 2320
    assert report["merchants"][0]["merchant"] == "Shoes"

    progress = (
        await client.get(
            "/api/progress", params={"period": "month", "date": str(TODAY)}, headers=me
        )
    ).json()
    spending = next(a for a in progress["areas"] if a["key"] == "spending")
    assert spending["lower_is_better"] and spending["planned"] == 25000


@pytest.mark.anyio
async def test_categories(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    cats = (await client.get("/api/money/categories", headers=me)).json()
    assert {"Food", "Salary"} <= {c["name"] for c in cats}
    food = next(c["id"] for c in cats if c["name"] == "Food")
    await post(client, me, "/categories", {"name": "food"}, 422)  # duplicate name
    sub = await post(client, me, "/categories", {"name": "Eating out", "parent_id": food})
    await post(
        client, me, "/categories", {"name": "Deep", "parent_id": sub["id"]}, 422
    )  # two levels max
    salary = next(c["id"] for c in cats if c["name"] == "Salary")
    await post(
        client, me, "/categories", {"name": "Odd", "parent_id": salary}, 422
    )  # kinds must match
    ordered = (
        await client.put("/api/money/categories/order", json={"ids": [sub["id"], food]}, headers=me)
    ).json()
    assert [c["name"] for c in ordered if c["kind"] == "expense"][:2] == ["Eating out", "Food"]


@pytest.mark.anyio
async def test_bills_pay_and_calendar(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    bill = await post(
        client,
        me,
        "/bills",
        {
            "title": "Electricity",
            "amount": 1450,
            "account_id": ids["bank"],
            "start_date": str(TODAY),
        },
    )
    assert bill["status"] == "due_today" and bill["next_due"] == str(TODAY)

    summary = (await client.get("/api/today", headers=me)).json()
    assert any(
        a["title"].startswith("Electricity") and a["meta"] == "Due today"
        for a in summary["attention"]
    )
    cal = (
        await client.get(
            "/api/calendar", params={"start": "2026-12-14", "end": "2027-01-24"}, headers=me
        )
    ).json()
    assert [i["date"] for i in cal if i["kind"] == "bill"] == [str(TODAY), "2027-01-19"]

    await post(
        client, me, f"/bills/{bill['id']}/pay", {"due_date": "2026-12-20"}, 422
    )  # not a due date
    entry = await post(client, me, f"/bills/{bill['id']}/pay", {"due_date": str(TODAY)})
    assert (
        entry["amount"] == 1450 and entry["category"] == "Bills" and entry["bill_id"] == bill["id"]
    )
    await post(client, me, f"/bills/{bill['id']}/pay", {"due_date": str(TODAY)}, 422)  # once only

    cal = (
        await client.get(
            "/api/calendar", params={"start": "2026-12-14", "end": "2026-12-27"}, headers=me
        )
    ).json()
    assert not any(i["kind"] == "bill" for i in cal)
    bills = (await client.get("/api/money/bills", headers=me)).json()
    assert bills[0]["next_due"] == "2027-01-19" and bills[0]["status"] == "upcoming"

    response = await client.delete(
        f"/api/money/bills/{bill['id']}/pay", params={"due_date": str(TODAY)}, headers=me
    )
    assert response.status_code == 204
    page = (await client.get("/api/money/entries", headers=me)).json()
    assert page["total"] == 0


@pytest.mark.anyio
async def test_import_dedupes_and_categorises(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    await post(client, me, "/rules", {"match_text": "swiggy", "category_id": ids["Food"]})
    csv_text = (
        b"Statement for account XXXX1234\n"
        b"\n"
        b"Txn Date,Narration,Withdrawal Amt,Deposit Amt,Balance\n"
        b"19/12/2026,UPI-SWIGGY-ORDER,340.00,,1000\n"
        b"19/12/2026,CHAI STALL,20.00,,980\n"
        b"19/12/2026,CHAI STALL,20.00,,960\n"
        b'01/12/2026,SALARY DEC,,"52,000.00",53000\n'
        b"bad row,,,,\n"
    )
    files = {"file": ("statement.csv", csv_text, "text/csv")}
    preview = (await client.post("/api/money/import/preview", files=files, headers=me)).json()
    assert preview["headers"][0] == "Txn Date" and preview["total_rows"] == 5
    mapping = preview["guess"]
    data = {"account_id": ids["bank"], "mapping": json.dumps(mapping)}

    first = (await client.post("/api/money/import", files=files, data=data, headers=me)).json()
    assert first == {"added": 4, "duplicates": 0, "skipped": 1, "categorised": 2}  # rule + Salary
    again = (await client.post("/api/money/import", files=files, data=data, headers=me)).json()
    assert again["added"] == 0 and again["duplicates"] == 4

    page = (await client.get("/api/money/entries", params={"q": "swiggy"}, headers=me)).json()
    assert page["items"][0]["category"] == "Food"
    bad = {"file": ("notes.pdf", b"%PDF", "application/pdf")}
    assert (
        await client.post("/api/money/import/preview", files=bad, headers=me)
    ).status_code == 422

    export = await client.get("/api/money/entries/export", headers=me)
    assert export.status_code == 200 and "UPI-SWIGGY-ORDER" in export.text


@pytest.mark.anyio
async def test_csv_export_blocks_formulas(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    await post(
        client,
        me,
        "/entries",
        {
            "kind": "expense",
            "amount": 1,
            "account_id": ids["bank"],
            "merchant": "=HYPERLINK(1)",
            "date": str(TODAY),
        },
    )
    export = (await client.get("/api/money/entries/export", headers=me)).text
    assert "'=HYPERLINK(1)" in export


@pytest.mark.anyio
async def test_quick_add_expense_and_bill(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    ids = await setup(client, me)
    saved = (
        await client.post("/api/quick-add", json={"text": "Spent 340 on lunch cash"}, headers=me)
    ).json()
    assert saved["saved_as"] == "expense"
    entry = (await client.get("/api/money/entries", headers=me)).json()["items"][0]
    assert (entry["account_id"], entry["amount"], entry["category"]) == (ids["cash"], 340, None)
    bill = (
        await client.post(
            "/api/quick-add", json={"text": "Pay internet on 5th every month 999"}, headers=me
        )
    ).json()
    assert bill["saved_as"] == "bill"
    assert (await client.get("/api/money/bills", headers=me)).json()[0]["amount"] == 999


@pytest.mark.anyio
async def test_quick_add_expense_without_accounts_goes_to_inbox(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    saved = (
        await client.post("/api/quick-add", json={"text": "Spent 340 on lunch"}, headers=me)
    ).json()
    assert saved["saved_as"] == "inbox"


@pytest.mark.anyio
async def test_jars_feed_goals_and_splits_settle(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    goal = (
        await client.post(
            "/api/goals",
            json={
                "title": "Save ₹10,000",
                "period": "month",
                "period_start": "2026-12-01",
                "progress_mode": "target",
                "target_value": 10000,
                "unit": "₹",
            },
            headers=me,
        )
    ).json()
    jar = await post(
        client, me, "/jars", {"name": "Rishikesh trip", "target": 15000, "goal_id": goal["id"]}
    )
    jar = await post(client, me, f"/jars/{jar['id']}/moves", {"amount": 4800}, 200)
    assert jar["saved"] == 4800
    await post(client, me, f"/jars/{jar['id']}/moves", {"amount": -5000}, 422)
    goal_now = (await client.get(f"/api/goals/{goal['id']}", headers=me)).json()
    assert goal_now["progress"]["done"] == 4800

    split = await post(
        client,
        me,
        "/splits",
        {
            "title": "Dinner",
            "shares": [
                {"person": "Rahul", "amount": 650},
                {"person": "Priya", "amount": 500},
                {"person": "rahul ", "amount": 100, "owed_by": "me"},
            ],
        },
    )
    assert len(split["shares"]) == 3
    overview = (await client.get("/api/money/splits", headers=me)).json()
    assert overview["owed_to_you"] == 1050 and overview["you_owe"] == 0
    rahul = next(p for p in overview["people"] if p["person"] == "Rahul")
    assert rahul["net"] == 550
    after = (await client.post(f"/api/money/splits/settle/{rahul['person_id']}", headers=me)).json()
    assert after["owed_to_you"] == 500 and [p["person"] for p in after["people"]] == ["Priya"]


@pytest.mark.anyio
async def test_month_in_money_summary(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    uid = jwt.decode(me["Authorization"].split()[1], options={"verify_signature": False})["sub"]
    async with db.get_sessionmaker()() as session:
        assert await month_text(session, uid, TODAY) is None  # nothing logged: no message
    ids = await setup(client, me)
    await client.patch(
        f"/api/money/categories/{ids['Food']}", json={"monthly_limit": 1000}, headers=me
    )
    rows = [
        ("expense", 1200, "Food", str(TODAY)),
        ("expense", 300, "Transport", str(TODAY)),
        ("income", 50000, "Salary", str(TODAY)),
        ("expense", 3000, "Food", "2026-11-10"),
    ]
    for kind, amount, cat, day in rows:
        body = {"kind": kind, "amount": amount, "account_id": ids["bank"], "date": day}
        await post(client, me, "/entries", {**body, "category_id": ids[cat]})
    async with db.get_sessionmaker()() as session:
        text = await month_text(session, uid, TODAY)
    assert text is not None
    lines = text.split("\n")
    assert lines[0] == "Spent ₹1,500, 50% less than November"
    assert lines[1] == "Earned ₹50,000 · saved 97%"
    assert lines[2] == "Top: Food ₹1,200 · Transport ₹300"
    assert lines[3] == "Over the limit: Food"
