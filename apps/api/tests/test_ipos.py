"""IPOs: reading the GMP pages, merging them, the feed and cron, applications, reminders.

The sample pages are small hand-written tables with the sites' real column headings."""

import datetime as dt
from collections.abc import AsyncIterator, Iterator
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core import db
from app.core.config import get_settings
from app.ipos.hooks import ipo_reminders
from app.ipos.models import FEED_ID, IpoFeedRow
from app.ipos.parse import (
    Page,
    Row,
    dates,
    gmp_of,
    merge,
    parse_dates,
    parse_page,
    parse_subscription,
    same,
    stamp,
)
from app.ipos.router import get_downloader
from app.ipos.schemas import Ipo, IpoQuote
from app.ipos.update import IST, update
from app.main import app
from app.profiles.models import ProfileRow
from app.reminders.registry import Tick
from tests.conftest import Headers, NewUser
from tests.test_reminders import user_id

NOW = dt.datetime(2026, 12, 24, 12, 30, tzinfo=IST)
D = dt.date


def ipomaster_page(today: dt.date) -> str:
    o, c = today - dt.timedelta(days=1), today + dt.timedelta(days=1)
    span = f"{o.day} {o:%b} → {c.day} {c:%b}"
    return f"""
    <h2>Mainboard IPOs</h2>
    <table><tr><th>Company</th><th>Dates</th><th>Price band</th><th>Lot</th>
      <th>Min. investment</th><th>GMP</th><th>Subs.</th><th>Size</th><th>Status</th></tr>
    <tr><th><img alt="logo">
      <a href="https://ipomaster.net/ipos/supreet-chemicals-ipo">Supreet Chemicals</a>
      <span>BSE &amp; NSE</span></th><td>{span}</td><td>₹134–142</td><td>105</td><td>₹14,910</td>
      <td>+₹12 +8.5%</td><td>7.42x</td><td>₹400 Cr</td><td>Closes today</td></tr>
    </table>
    <h2>SME IPOs ● 1 live</h2>
    <table><tr><th>Company</th><th>Dates</th><th>Price band</th><th>Lot</th>
      <th>Min. investment</th><th>GMP</th><th>Subs.</th><th>Size</th><th>Status</th></tr>
    <tr><th><a href="https://ipomaster.net/ipos/maharaja-polyfab-ipo">Maharaja Polyfab</a> BSE</th>
      <td>{span}</td><td>₹84</td><td>1,600</td><td>₹2,68,800</td><td>₹0 0.0%</td><td>—</td>
      <td>₹47.47 Cr</td><td>Open</td></tr>
    </table>
    <h2>Recent listings: GMP vs actual</h2>
    <table><tr><th>IPO</th><th>Listed</th><th>Issue → listing</th><th>Final GMP</th>
      <th>Listing gain</th></tr><tr><td>Old One SME</td><td>2 Dec</td><td>₹1 → ₹2</td>
      <td>+5%</td><td>+9%</td></tr></table>"""


def ipoguide_page() -> str:
    return """
    <table><tr><th>IPO / Company</th><th>Price Band</th><th>GMP &amp; Est. Gain (%)</th>
      <th>Est. Listing Price</th><th>Lot Size</th><th>Est. Profit/Lot</th></tr>
    <tr><td class="company-name"><a href="https://ipoguide.in/x">
        Maharaja Polyfab Limited (BSE SME)  </a><div><span>CLOSING TODAY</span></div></td>
      <td>₹84</td><td>₹0 (0.00%) 24 Dec, 09:37</td><td>₹84</td><td>1,600</td><td>₹0</td></tr>
    <tr><td><a href="https://ipoguide.in/y">Supreet Chemicals Limited</a></td>
      <td>₹134 – ₹142</td><td>₹15 +10.56% 23 Dec, 17:38</td><td>₹157</td><td>105</td>
      <td>₹1,575</td></tr>
    <tr><td><a href="https://ipoguide.in/z">Kestrel Logistics Ltd</a></td>
      <td>₹210 – ₹220</td><td>−₹4 −1.8% 24 Dec, 09:40</td><td>₹216</td><td>68</td><td>-</td></tr>
    </table>"""


SUBSCRIPTION = """
<p>Last updated 24 Dec 2026, 12:42 PM IST · day 3 figures</p>
<table><tr><th>Category</th><th>Shares offered</th><th>Shares bid</th><th>Subscription</th></tr>
<tr><td>QIB</td><td>56,33,804</td><td>1,24,08,480</td><td>2.20x</td></tr>
<tr><td>Retail</td><td>98,59,155</td><td>6,19,84,335</td><td>6.29x</td></tr>
<tr><td>Total</td><td>1,97,18,311</td><td>17,26,65,885</td><td>8.76x</td></tr></table>
<table><tr><th>Category</th><th>Lots reserved</th><th>Applications</th><th>Applied</th></tr>
<tr><td>NII</td><td>2,874</td><td>25,757</td><td>8.96x</td></tr>
<tr><td>Retail</td><td>93,896</td><td>4,96,120</td><td>5.28x</td></tr></table>"""

DETAIL = """
<p>The basis of allotment is expected on Mon, 28 Dec 2026. You can check.</p>
<dl><dt>Basis of allotment</dt><dd>Mon, 28 Dec</dd><dt>Listing date</dt><dd>Wed, 30 Dec</dd></dl>
<a href="https://ipomaster.net/ipo-allotment-status">Allotment status</a>
<a href="https://in.mpms.mufg.com/Initial_Offer/public-issues.html">Check allotment ↗</a>
<a href="javascript:alert(1)">Check allotment</a>"""


# ---------- reading pages ----------


@pytest.mark.parametrize(
    ("text", "high", "gmp"),
    [
        ("+₹12 +8.5%", 142, 12),
        ("₹0 (0.00%) 24 Dec, 09:37", 84, 0),
        ("−₹4 −1.8%", 220, -4),
        ("+50.3% +₹271", 539, 271),
        ("₹15 as of 22 Dec", 142, 15),
        ("+10%", 200, 20),
        ("12.5", 100, 12.5),
        ("-", 100, None),
        ("—", 100, None),
        ("+10%", None, None),
    ],
)
def test_gmp_figures(text: str, high: float | None, gmp: float | None) -> None:
    assert gmp_of(text, high) == gmp


def test_dates_guess_the_year_across_new_year() -> None:
    assert dates("22 Dec → 24 Dec", NOW) == [D(2026, 12, 22), D(2026, 12, 24)]
    assert dates("2 Jan", NOW) == [D(2027, 1, 2)]
    jan = dt.datetime(2027, 1, 3, tzinfo=IST)
    assert dates("30 Dec", jan) == [D(2026, 12, 30)]
    assert dates("31 Feb", NOW) == []
    assert stamp("24 Dec 2026, 7:15 PM IST", NOW) == "2026-12-24 19:15"
    assert stamp("22 Dec, 19:32", NOW) == "2026-12-22 19:32"
    assert stamp("no time", NOW) is None


def test_names_match_across_sites() -> None:
    assert same("Supreet Chemicals Limited", "Supreet Chemicals")
    assert same("Anjali Labtech MB", "Anjali Labtech")
    assert not same("Oswal", "Oswal Cables")  # too short to match by prefix
    assert not same("Krishna Buildspace", "Kestrel Logistics")


def test_reads_ipomaster_tables_by_heading() -> None:
    rows = {r.name: r for r in parse_page(ipomaster_page(NOW.date()), "ipomaster", "now", NOW)}
    assert set(rows) == {"Supreet Chemicals", "Maharaja Polyfab"}  # past listings skipped
    s = rows["Supreet Chemicals"]
    assert (s.gmp, s.low, s.high, s.lot, s.size) == (12, 134, 142, 105, 400)
    assert (s.segment, s.exchange, s.slug) == ("Mainboard", "NSE/BSE", "supreet-chemicals-ipo")
    assert (s.open, s.close) == (D(2026, 12, 23), D(2026, 12, 25))
    m = rows["Maharaja Polyfab"]
    assert (m.gmp, m.segment, m.exchange, m.high, m.low) == (0, "SME", "BSE", 84, 84)


def test_reads_ipoguide_names_and_times() -> None:
    rows = {r.name: r for r in parse_page(ipoguide_page(), "ipoguide", "now", NOW)}
    assert set(rows) == {"Maharaja Polyfab", "Supreet Chemicals", "Kestrel Logistics"}
    assert (rows["Maharaja Polyfab"].segment, rows["Maharaja Polyfab"].at) == (
        "SME",
        "2026-12-24 09:37",
    )
    assert rows["Supreet Chemicals"].at == "2026-12-23 17:38"
    assert rows["Kestrel Logistics"].gmp == -4
    assert rows["Supreet Chemicals"].open is None  # no dates on this site: never guessed


def test_reads_subscription_and_dates() -> None:
    sub = parse_subscription(SUBSCRIPTION, "fallback", NOW)
    assert sub is not None
    assert (sub.total, sub.retail, sub.lots, sub.apps, sub.at) == (
        8.76,
        6.29,
        93896,
        496120,
        "2026-12-24 12:42",
    )
    assert parse_subscription("<table><tr><th>x</th></tr></table>", "x", NOW) is None
    found = parse_dates(DETAIL, D(2026, 12, 24), NOW)
    assert found == {
        "allot": D(2026, 12, 28),
        "listing": D(2026, 12, 30),
        "check": "https://in.mpms.mufg.com/Initial_Offer/public-issues.html",
    }
    assert parse_dates(DETAIL, D(2026, 10, 1), NOW) == {
        "check": "https://in.mpms.mufg.com/Initial_Offer/public-issues.html"
    }  # dates far from the close are not trusted


# ---------- merging ----------


def ipo(name: str = "Supreet Chemicals", **extra: Any) -> Ipo:
    base: dict[str, Any] = {
        "name": name,
        "segment": "Mainboard",
        "exchange": "NSE/BSE",
        "open": D(2026, 12, 22),
        "close": D(2026, 12, 24),
        "low": 134,
        "high": 142,
        "lot": 105,
    }
    return Ipo.model_validate(base | extra)


def test_merge_replaces_a_sites_figure_and_never_invents_one() -> None:
    saved = [
        ipo(
            quotes=[
                IpoQuote(source="ipomaster", gmp=9, at="2026-12-23 10:00"),
                IpoQuote(source="ipo4u", gmp=11, at="2026-12-23 10:00"),
            ]
        )
    ]
    fresh = Page("ipomaster", [Row("Supreet Chemicals", "ipomaster", 12, "2026-12-24 12:30")])
    blank = Page("ipoguide", [Row("Supreet Chemicals Ltd", "ipoguide", None, "x")])
    [merged] = merge(saved, [fresh, blank], NOW.date())
    assert sorted((q.source, q.gmp) for q in merged.quotes) == [("ipo4u", 11), ("ipomaster", 12)]
    assert [(h.date, h.gmp) for h in merged.history] == [(NOW.date(), 11.5)]


def test_merge_adds_only_complete_new_ipos_and_drops_old_ones() -> None:
    complete = Row(
        "New Co", "ipomaster", 5, "x", high=50, low=48, open=D(2026, 12, 28), close=D(2026, 12, 30)
    )
    no_dates = Row("Half Co", "ipoguide", 5, "x", high=50)
    crazy = Row("New Co", "ipoguide", 500, "x")  # over 3x the price: a misread, dropped
    old = ipo("Long Gone", open=D(2026, 11, 20), close=D(2026, 11, 25))
    merged = merge(
        [old], [Page("ipomaster", [complete]), Page("ipoguide", [no_dates, crazy])], NOW.date()
    )
    assert [i.name for i in merged] == ["New Co"]
    assert [(q.source, q.gmp) for q in merged[0].quotes] == [("ipomaster", 5)]
    assert merged[0].segment == "Mainboard" and merged[0].lot is None


@pytest.mark.anyio
async def test_update_keeps_the_old_list_when_every_site_fails() -> None:
    async def refuse(url: str) -> str:
        raise RuntimeError("HTTP 403")

    saved = [ipo()]
    result = await update(saved, refuse, NOW)
    assert not result.ok and result.ipos is saved
    assert {s for s, _ in result.failed} == {"ipomarket", "ipomaster", "ipoguide", "ipo4u"}


# ---------- the feed and cron ----------


class Sites:
    """Saved pages by URL; anything else fails like a refusal."""

    def __init__(self) -> None:
        today = dt.datetime.now(IST).date()
        self.pages = {
            "https://ipomaster.net/": ipomaster_page(today),
            "https://ipoguide.in/gmp.php": ipoguide_page(),
            "https://ipomaster.net/ipo/supreet-chemicals-ipo/subscription": SUBSCRIPTION,
        }
        self.asked: list[str] = []

    async def __call__(self, url: str) -> str:
        self.asked.append(url)
        if url not in self.pages:
            raise RuntimeError("HTTP 403")
        return self.pages[url]


@pytest.fixture
async def sites() -> AsyncIterator[Sites]:
    fake = Sites()
    async with db.get_sessionmaker()() as session, session.begin():
        await session.execute(delete(IpoFeedRow))
    app.dependency_overrides[get_downloader] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_downloader, None)


@pytest.fixture
def cron_secret(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("CRON_SECRET", "cron-test")
    get_settings.cache_clear()
    yield
    monkeypatch.undo()
    get_settings.cache_clear()


async def call(
    client: AsyncClient, me: Headers, method: str, path: str, body: Any = None, code: int = 200
) -> Any:
    response = await client.request(method, path, headers=me, json=body)
    assert response.status_code == code, response.text
    return response.json() if response.content else None


@pytest.fixture
async def me(new_user: NewUser) -> Headers:
    return await new_user()


@pytest.mark.anyio
async def test_cron_builds_the_feed(
    client: AsyncClient, me: Headers, sites: Sites, cron_secret: None
) -> None:
    empty = await call(client, me, "GET", "/api/ipos")
    assert empty == {"updated": None, "failed": [], "ipos": []}

    assert (await client.post("/api/cron/ipos")).status_code == 401
    response = await client.post("/api/cron/ipos", headers={"Authorization": "Bearer cron-test"})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["ok"] and result["ipos"] == 2
    assert {"ipomarket", "ipo4u", "dates: Supreet Chemicals"} <= set(result["failed"])

    feed = await call(client, me, "GET", "/api/ipos")
    assert feed["updated"] is not None and "ipo4u" in feed["failed"]
    s = next(i for i in feed["ipos"] if i["name"] == "Supreet Chemicals")
    assert sorted((q["source"], q["gmp"]) for q in s["quotes"]) == [
        ("ipoguide", 15),
        ("ipomaster", 12),
    ]
    assert (s["sub"]["apps"], s["sub"]["lots"]) == (496120, 93896)
    assert "Kestrel Logistics" not in {i["name"] for i in feed["ipos"]}  # no dates anywhere


@pytest.mark.anyio
async def test_refresh_waits_half_an_hour(client: AsyncClient, me: Headers, sites: Sites) -> None:
    first = await call(client, me, "POST", "/api/ipos/refresh")
    assert len(first["ipos"]) == 2
    asked = len(sites.asked)
    again = await call(client, me, "POST", "/api/ipos/refresh")
    assert again["updated"] == first["updated"] and len(sites.asked) == asked


@pytest.mark.anyio
async def test_feed_needs_sign_in(client: AsyncClient) -> None:
    assert (await client.get("/api/ipos")).status_code == 401


# ---------- applications ----------


async def seed(*ipos: Ipo) -> None:
    rows = [i.model_dump(mode="json") for i in ipos]
    async with db.get_sessionmaker()() as session, session.begin():
        await session.execute(delete(IpoFeedRow))
        session.add(IpoFeedRow(id=FEED_ID, ipos=rows, failed=[]))


@pytest.mark.anyio
async def test_apply_allot_sell_and_profit(client: AsyncClient, me: Headers, sites: Sites) -> None:
    await seed(
        ipo(), ipo("Tiny Co", segment="SME", high=100, low=95, lot=1200), ipo("No Lot", lot=None)
    )
    a = await call(
        client,
        me,
        "POST",
        "/api/ipos/applications",
        {"ipo_name": "supreet chemicals", "lots": 1},
        201,
    )
    assert (a["ipo_name"], a["price"], a["amount"], a["status"]) == (
        "Supreet Chemicals",
        142,
        14910,
        "applied",
    )
    await call(
        client,
        me,
        "POST",
        "/api/ipos/applications",
        {"ipo_name": "Supreet Chemicals", "lots": 1},
        422,
    )
    await call(
        client, me, "POST", "/api/ipos/applications", {"ipo_name": "Tiny Co", "lots": 1}, 422
    )  # SME: 2 lots
    sme = await call(
        client, me, "POST", "/api/ipos/applications", {"ipo_name": "Tiny Co", "lots": 2}, 201
    )
    assert sme["amount"] == 240000
    await call(client, me, "POST", "/api/ipos/applications", {"ipo_name": "No Lot", "lots": 1}, 422)
    await call(client, me, "POST", "/api/ipos/applications", {"ipo_name": "Nobody", "lots": 1}, 404)

    path = f"/api/ipos/applications/{a['id']}"
    await call(client, me, "PATCH", path, {"status": "allotted"}, 422)  # how many shares?
    a = await call(client, me, "PATCH", path, {"status": "allotted", "shares": 105})
    a = await call(client, me, "PATCH", path, {"open_price": 150.5})
    assert (a["status"], a["shares"], a["open_price"], a["profit"]) == (
        "allotted",
        105,
        150.5,
        None,
    )
    await call(client, me, "PATCH", path, {"status": "sold"}, 422)  # at what price?
    a = await call(client, me, "PATCH", path, {"status": "sold", "sold_price": 158})
    assert (a["profit"], a["sold_on"]) == (1680, "2026-12-19")

    b = await call(
        client, me, "PATCH", f"/api/ipos/applications/{sme['id']}", {"status": "not_allotted"}
    )
    assert (b["shares"], b["profit"]) == (None, None)

    listed = await call(client, me, "GET", "/api/ipos/applications")
    assert {x["ipo_name"] for x in listed} == {"Supreet Chemicals", "Tiny Co"}
    other = await call(client, me, "GET", "/api/ipos/applications", code=200)
    assert len(other) == 2
    await call(client, me, "DELETE", path, code=204)
    await call(client, me, "DELETE", path, code=404)


@pytest.mark.anyio
async def test_applications_are_private(
    client: AsyncClient, me: Headers, new_user: NewUser, sites: Sites
) -> None:
    await seed(ipo())
    a = await call(
        client,
        me,
        "POST",
        "/api/ipos/applications",
        {"ipo_name": "Supreet Chemicals", "lots": 1},
        201,
    )
    other = await new_user()
    assert await call(client, other, "GET", "/api/ipos/applications") == []
    await call(
        client, other, "PATCH", f"/api/ipos/applications/{a['id']}", {"status": "not_allotted"}, 404
    )
    await call(client, other, "DELETE", f"/api/ipos/applications/{a['id']}", code=404)


# ---------- reminders ----------


async def due_at(me: Headers, local: dt.datetime) -> list[Any]:
    async with db.get_sessionmaker()() as session:
        profile = await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
        assert profile is not None
        at = local.replace(tzinfo=ZoneInfo(profile.timezone))
        tick = Tick(session, profile, at - dt.timedelta(minutes=5), at + dt.timedelta(minutes=1))
        return [due for due in await ipo_reminders(tick) if tick.fires(due)]


@pytest.mark.anyio
async def test_reminders_follow_the_ipo_dates(
    client: AsyncClient, me: Headers, sites: Sites
) -> None:
    quotes = [IpoQuote(source="ipomaster", gmp=13.5, at="x")]
    await seed(ipo(allot=D(2026, 12, 28), listing=D(2026, 12, 30), quotes=quotes))
    await call(client, me, "GET", "/api/me")
    assert await due_at(me, dt.datetime(2026, 12, 24, 15, 30)) == []  # not applied yet
    a = await call(
        client,
        me,
        "POST",
        "/api/ipos/applications",
        {"ipo_name": "Supreet Chemicals", "lots": 1},
        201,
    )

    [mandate] = await due_at(me, dt.datetime(2026, 12, 24, 15, 30))
    assert mandate.title == "Supreet Chemicals closes today" and "5 pm" in mandate.body
    assert await due_at(me, dt.datetime(2026, 12, 24, 12, 0)) == []
    [allot] = await due_at(me, dt.datetime(2026, 12, 28, 18, 0))
    assert "allotment" in allot.title

    await call(
        client,
        me,
        "PATCH",
        f"/api/ipos/applications/{a['id']}",
        {"status": "allotted", "shares": 105},
    )
    assert await due_at(me, dt.datetime(2026, 12, 28, 18, 0)) == []  # already know
    [listing] = await due_at(me, dt.datetime(2026, 12, 30, 9, 30))
    assert listing.title == "Supreet Chemicals lists at 10 am" and "₹155.50" in listing.body
    assert listing.url == "/investments?view=applications"

    await call(
        client,
        me,
        "PATCH",
        f"/api/ipos/applications/{a['id']}",
        {"status": "sold", "sold_price": 150},
    )
    assert await due_at(me, dt.datetime(2026, 12, 30, 9, 30)) == []
