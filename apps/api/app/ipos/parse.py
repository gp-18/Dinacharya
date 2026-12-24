"""Reads public IPO pages: HTML in, plain data out (a port of the brief's parse.mjs).

Tables are read by their column headings, so small layout changes don't break them.
Nothing is invented: a figure a site doesn't show stays None, and an IPO without its
dates and price is left out.
"""

import re
import statistics
from dataclasses import dataclass, field, fields
from datetime import date, datetime, timedelta
from typing import Any

from bs4 import BeautifulSoup, Tag

from app.ipos.schemas import Ipo, IpoHistoryPoint, IpoQuote, IpoSubscription, Segment

MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
MON = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"
NOISE = re.compile(r"\b(limited|ltd|ipo|sme|india|nse|bse|private|pvt)\b")
KEEP_DAYS = 21  # IPOs that closed longer ago drop off the list
HISTORY_DAYS = 30


def clean(text: str | None) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def nums(text: str) -> list[float]:
    return [float(n) for n in re.findall(r"\d+(?:\.\d+)?", text.replace(",", ""))]


def key(name: str) -> str:
    """A name reduced for matching: 'Supreet Chemicals Ltd IPO' -> 'supreetchemicals'."""
    return re.sub(r"[^a-z0-9]+", "", NOISE.sub(" ", name.lower()))


def same(a: str, b: str) -> bool:
    a, b = key(a), key(b)
    return a == b or (min(len(a), len(b)) >= 6 and (a.startswith(b) or b.startswith(a)))


def head[T](items: list[T]) -> T | None:
    return items[0] if items else None


def median(values: list[float]) -> float | None:
    return statistics.median(values) if values else None


def dates(text: str, now: datetime) -> list[date]:
    """Every '22 Dec', '22-Dec-2026' or '22 December, 2026' in the text. A missing year is
    the one that puts the date within six months of now."""
    found: list[date] = []
    for m in re.finditer(rf"(\d{{1,2}})[\s-]+({MON})[a-z]*(?:[\s,-]+(20\d\d))?", text, re.I):
        month = MONTHS.index(m[2].lower()) + 1
        year = int(m[3]) if m[3] else now.year
        if not m[3]:
            gap = month - now.month
            year += -1 if gap > 6 else 1 if gap < -6 else 0
        try:
            found.append(date(year, month, int(m[1])))
        except ValueError:
            continue
    return found


def stamp(text: str, now: datetime) -> str | None:
    """The last '24 Dec, 09:37' or '24 Dec 2026, 7:15 AM' in the text, as 'YYYY-MM-DD HH:MM'."""
    pattern = rf"(\d{{1,2}}\s+(?:{MON})[a-z]*(?:\s+20\d\d)?),?\s+(\d{{1,2}}):(\d\d)\s*(am|pm)?"
    matches = list(re.finditer(pattern, text, re.I))
    if not matches:
        return None
    m = matches[-1]
    day = dates(m[1], now)
    if not day:
        return None
    hour = int(m[2])
    if m[4]:
        hour = hour % 12 + (12 if m[4].lower() == "pm" else 0)
    if hour > 23:
        return None
    return f"{day[0].isoformat()} {hour:02d}:{m[3]}"


def gmp_of(text: str, high: float | None) -> float | None:
    """'+₹12', '-₹4' (any dash), '₹0 (0.00%)', '+50.3% +₹271' or '+8.5%' of the upper price."""
    text = re.sub("[\u2212\u2013]", "-", clean(text).replace(",", ""))
    if m := re.search(r"([+-]?)\s*(?:₹|rs\.?)\s*([+-]?)\s*(\d+(?:\.\d+)?)", text, re.I):
        return (-1 if "-" in (m[1], m[2]) else 1) * float(m[3])
    if m := re.search(r"([+-]?\d+(?:\.\d+)?)\s*%", text):
        return round(high * float(m[1]) / 100, 2) if high else None
    return float(text) if re.fullmatch(r"[+-]?\d+(?:\.\d+)?", text) else None


@dataclass
class Row:
    """What one site's table says about one IPO."""

    name: str
    source: str
    gmp: float | None
    at: str
    slug: str | None = None
    low: float | None = None
    high: float | None = None
    lot: int | None = None
    size: float | None = None
    segment: Segment | None = None
    exchange: str | None = None
    open: date | None = None
    close: date | None = None


@dataclass
class Page:
    source: str
    rows: list[Row] = field(default_factory=list)


def _soup(html: str) -> BeautifulSoup:
    soup = BeautifulSoup(html, "html.parser")
    for junk in soup(["script", "style", "svg", "noscript"]):
        junk.decompose()
    return soup


def _cells(row: Tag) -> list[Tag]:
    return row.find_all(["td", "th"], recursive=False)


def _name_of(cell: Tag) -> tuple[str | None, str]:
    """The IPO's name in a cell, and the link it carries. The name is the longest piece of
    text in the cell's link; badges like 'CLOSING TODAY' are shorter."""
    link = next(
        (
            a
            for a in cell.find_all("a")
            if len(clean(a.get_text())) > 3
            and not re.match(r"(gmp|full ipo|trend)", clean(a.get_text()), re.I)
        ),
        None,
    )
    parts = [clean(s) for s in (link or cell).find_all(string=True)]
    longest = max(parts, key=len, default="")
    name = re.sub(r"\s*\((NSE|BSE)?\s*SME\)", "", longest, flags=re.I)
    name = re.sub(r"\s+(IPO|SME|Limited|Ltd\.?)\b.*$", "", name, flags=re.I).strip()
    href = str(link.get("href") or "") if link else ""
    return (name if name and key(name) else None), href


def _segment(text: str, near: str) -> Segment | None:
    if re.search(r"\bsme\b", text, re.I) or (
        re.search(r"\bsme\b", near, re.I) and not re.search("mainboard", near, re.I)
    ):
        return "SME"
    return "Mainboard" if re.search("mainboard", text + near, re.I) else None


def _exchange(text: str) -> str | None:
    nse, bse = re.search(r"\bnse\b", text, re.I), re.search(r"\bbse\b", text, re.I)
    if nse and bse:
        return "NSE/BSE"
    return "NSE" if nse else "BSE" if bse else None


def parse_page(html: str, source: str, at: str, now: datetime) -> list[Row]:
    """Every IPO in the page's GMP tables. Tables of past listings are skipped."""
    found: dict[str, Row] = {}
    for table in _soup(html).find_all("table"):
        rows = table.find_all("tr")
        if len(rows) < 2:
            continue
        heads = [clean(c.get_text(" ")).lower() for c in _cells(rows[0])]

        def col(test: str, heads: list[str] = heads, avoid: str | None = None) -> int:
            return next(
                (
                    i
                    for i, h in enumerate(heads)
                    if re.search(test, h) and not (avoid and re.search(avoid, h))
                ),
                -1,
            )

        if any(re.search("final gmp|listing gain|actual gain", h) for h in heads):
            continue
        g = col("gmp", avoid=r"^gmp %$")
        if g < 1:
            continue
        n = max(0, col("company|ipo name|^ipo"))
        b = col("price", avoid="listing")
        lot_col, dates_col = col("^lot"), col("^dates?$")
        open_col, close_col = col("^open"), col("^close")
        exch_col, size_col = col("exchange"), col(r"^(issue )?size")
        updated_col = col("updated")
        heading = table.find_previous(["h1", "h2", "h3", "h4"])
        near = clean(heading.get_text(" ")) if heading else ""

        for tr in rows[1:]:
            cells = _cells(tr)
            if len(cells) <= max(g, n):
                continue

            def text(i: int, cells: list[Tag] = cells) -> str:
                return clean(cells[i].get_text(" ")) if 0 <= i < len(cells) else ""

            name, href = _name_of(cells[n])
            if not name:
                continue
            prices = nums(text(b))
            high = max(prices) if prices else None
            both = f"{text(n)} {text(exch_col)} {href}"
            span = dates(text(dates_col), now)
            slug = re.search(r"/ipos?/([a-z0-9-]{3,80})(?:[/?#]|$)", href)
            lots = nums(text(lot_col))
            row = Row(
                name=name,
                source=source,
                gmp=gmp_of(text(g), high),
                at=stamp(text(updated_col), now)
                or stamp(text(g), now)
                or stamp(text(n), now)
                or at,
                slug=slug[1] if slug and source == "ipomaster" else None,
                low=min(prices) if prices else None,
                high=high,
                lot=int(lots[0]) if lots and lots[0] >= 1 else None,
                size=head(nums(text(size_col))) if re.search("cr", text(size_col), re.I) else None,
                segment=_segment(both, near),
                exchange=_exchange(both),
                open=span[0] if span else head(dates(text(open_col), now)),
                close=span[1] if len(span) > 1 else head(dates(text(close_col), now)),
            )
            k = key(name)
            if (seen := found.get(k)) is None:
                found[k] = row
            else:  # the same IPO in two tables: fill what the first one lacked
                for f in fields(Row):
                    if getattr(seen, f.name) is None:
                        setattr(seen, f.name, getattr(row, f.name))
    return list(found.values())


def merge(saved: list[Ipo], pages: list[Page], today: date) -> list[Ipo]:
    """Fold what each site shows into the saved list. A site's fresh figure replaces its
    old one; a site without a figure is left out, never guessed."""
    sources = {p.source for p in pages}
    ipos = [
        i.model_copy(update={"quotes": [q for q in i.quotes if q.source not in sources]})
        for i in saved
    ]
    every_row = [r for p in pages for r in p.rows]
    for page in pages:
        for row in page.rows:
            ipo = next((i for i in ipos if same(i.name, row.name)), None)
            if ipo is None:
                ipo = _new(row.name, [r for r in every_row if same(r.name, row.name)])
                if ipo is None:
                    continue
                ipos.append(ipo)
            if row.slug:
                ipo.slug = row.slug
            ipo.lot = ipo.lot or row.lot
            ipo.size = ipo.size or row.size
            if (
                row.gmp is not None
                and abs(row.gmp) <= ipo.high * 3
                and not any(q.source == row.source for q in ipo.quotes)
            ):
                ipo.quotes.append(IpoQuote(source=row.source, gmp=row.gmp, at=row.at))

    oldest = today - timedelta(days=KEEP_DAYS)
    kept = [i for i in ipos if i.close >= oldest]
    for ipo in kept:
        m = median([q.gmp for q in ipo.quotes])
        if m is not None and pages:
            others = [h for h in ipo.history if h.date != today]
            ipo.history = [*others, IpoHistoryPoint(date=today, gmp=m)][-HISTORY_DAYS:]
    return kept


def _new(name: str, rows: list[Row]) -> Ipo | None:
    """A new IPO from every site's row for it, or None without dates and a price."""

    def first(attr: str) -> Any:
        return next((v for r in rows if (v := getattr(r, attr)) is not None), None)

    opens, closes, high = first("open"), first("close"), first("high")
    if not (opens and closes and high) or opens > closes:
        return None
    return Ipo(
        name=name,
        segment=first("segment") or "Mainboard",
        exchange=first("exchange") or "",
        open=opens,
        close=closes,
        low=first("low") or high,
        high=high,
        lot=first("lot"),
        size=first("size"),
        slug=first("slug"),
    )


def parse_subscription(html: str, at: str, now: datetime) -> IpoSubscription | None:
    """Total and retail subscription, applications and lots reserved, from an IPO's
    subscription page. None when the page shows neither."""
    soup = _soup(html)
    total = retail = None
    lots = apps = None
    for table in soup.find_all("table"):
        grid = [[clean(c.get_text(" ")) for c in _cells(tr)] for tr in table.find_all("tr")]
        if len(grid) < 2:
            continue
        heads = [h.lower() for h in grid[0]]

        def col(test: str, heads: list[str] = heads) -> int:
            return next((i for i, h in enumerate(heads) if re.search(test, h)), -1)

        retail_row = next(
            (r for r in grid[1:] if r and re.match(r"\W*(retail|individual)", r[0], re.I)), None
        )
        total_row = next((r for r in grid[1:] if r and re.match(r"\W*total", r[0], re.I)), None)

        def value(row: list[str] | None, i: int) -> float | None:
            if row is None or i <= 0 or i >= len(row) or not re.search(r"\d", row[i]):
                return None
            return nums(row[i])[0]

        applied, reserved = col(r"^applications?$"), col(r"lots? reserved")
        subscribed, offered = col(r"^subscri"), col(r"shares offered")
        if applied > 0 and reserved > 0:
            a, lo = value(retail_row, applied), value(retail_row, reserved)
            apps = apps if apps is not None else (int(a) if a is not None else None)
            lots = lots if lots is not None else (int(lo) if lo is not None else None)
        elif subscribed > 0 and offered > 0:
            retail = retail if retail is not None else value(retail_row, subscribed)
            total = total if total is not None else value(total_row, subscribed)
    if retail is None and not (lots and apps):
        return None
    updated = re.search(r"last updated.{0,60}", clean(soup.get_text(" ")), re.I)
    return IpoSubscription(
        total=total,
        retail=retail,
        lots=lots,
        apps=apps,
        at=(stamp(updated[0], now) if updated else None) or at,
    )


def parse_dates(html: str, close: date, now: datetime) -> dict[str, Any]:
    """Allotment and listing dates and the registrar's allotment link from an IPO's page.
    A date that isn't shown, or isn't within two weeks after bidding closes, stays unknown."""
    soup = _soup(html)
    text = clean(soup.get_text(" "))

    def after(label: str) -> date | None:
        for m in re.finditer(label, text, re.I):
            found = dates(text[m.end() : m.end() + 24], now)
            if found and close < found[0] < close + timedelta(days=15):
                return found[0]
        return None

    out: dict[str, Any] = {}
    allot, listing = after("basis of allotment"), after("listing date")
    if allot:
        out["allot"] = allot
    if listing and (not allot or listing > allot):
        out["listing"] = listing
    for a in soup.find_all("a", href=re.compile(r"^https://")):
        href = str(a.get("href"))
        if re.search(r"check allotment|allotment status on", a.get_text(" "), re.I) and (
            "ipomaster" not in href
        ):
            out["check"] = href
            break
    return out
