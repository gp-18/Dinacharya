"""Downloads the public IPO pages and folds them into the saved list (the brief's update.mjs).

A site that refuses, times out or shows a robot check is left out for that run: never
worked around. If no site gives a GMP, the old figures are kept.
"""

import asyncio
import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.ipos.parse import Page, merge, parse_dates, parse_page, parse_subscription
from app.ipos.schemas import Ipo

logger = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")
SOURCES = {
    "ipomarket": "https://www.ipomarket.in/gmp",
    "ipomaster": "https://ipomaster.net/",
    "ipoguide": "https://ipoguide.in/gmp.php",
    "ipo4u": "https://www.ipo4u.in/ipo-grey-market",
}
USER_AGENT = "Mozilla/5.0 (compatible; Dinacharya/1.0; personal planner)"
TIMEOUT_SECONDS = 15
DETAIL_AT_ONCE = 3  # stay light on ipomaster: three pages at a time
ROBOT_CHECK = re.compile(r"cf-challenge|captcha|are you a robot|verify you are human", re.I)

Get = Callable[[str], Awaitable[str]]


def detail_url(slug: str) -> str:
    return f"https://ipomaster.net/ipos/{slug}"


def subscription_url(slug: str) -> str:
    return f"https://ipomaster.net/ipo/{slug}/subscription"


async def download(url: str) -> str:
    async with httpx.AsyncClient(
        timeout=TIMEOUT_SECONDS,
        follow_redirects=True,
        headers={"user-agent": USER_AGENT, "accept": "text/html"},
    ) as client:
        response = await client.get(url)
    if response.status_code != 200:
        raise RuntimeError(f"HTTP {response.status_code}")  # a refusal is final
    if ROBOT_CHECK.search(response.text[:20_000]):
        raise RuntimeError("robot check")
    return response.text


@dataclass
class UpdateResult:
    ok: bool
    ipos: list[Ipo]
    failed: list[tuple[str, str]] = field(default_factory=list)


def ist_stamp(now: datetime) -> str:
    return now.astimezone(IST).strftime("%Y-%m-%d %H:%M")


async def update(
    saved: list[Ipo], get: Get = download, now: datetime | None = None
) -> UpdateResult:
    now = now or datetime.now(IST)
    local = now.astimezone(IST)
    today, at = local.date(), ist_stamp(now)
    failed: list[tuple[str, str]] = []

    async def read(source: str, url: str) -> Page | None:
        try:
            rows = parse_page(await get(url), source, at, local)
        except Exception as error:  # any failure leaves just this site out
            failed.append((source, str(error) or type(error).__name__))
            return None
        if not any(r.gmp is not None for r in rows):
            failed.append((source, "no GMP found on the page"))
            return None
        return Page(source, rows)

    pages = [p for p in await asyncio.gather(*(read(s, u) for s, u in SOURCES.items())) if p]
    if not pages:
        return UpdateResult(ok=False, ipos=saved, failed=failed)

    ipos = merge(saved, pages, today)
    gate = asyncio.Semaphore(DETAIL_AT_ONCE)

    async def details(ipo: Ipo) -> None:
        """Dates, the registrar link and application counts, only for IPOs near bidding."""
        if not ipo.slug or ipo.open > today + timedelta(days=4):
            return
        if ipo.close < today - timedelta(days=3):
            return
        async with gate:
            try:
                for name, value in parse_dates(
                    await get(detail_url(ipo.slug)), ipo.close, local
                ).items():
                    setattr(ipo, name, value)
            except Exception as error:
                failed.append((f"dates: {ipo.name}", str(error) or type(error).__name__))
            if ipo.open <= today:
                try:
                    html = await get(subscription_url(ipo.slug))
                    ipo.sub = parse_subscription(html, at, local) or ipo.sub
                except Exception as error:
                    failed.append((f"subscription: {ipo.name}", str(error) or type(error).__name__))

    await asyncio.gather(*(details(i) for i in ipos))
    for source, reason in failed:
        logger.warning("IPO update: %s failed: %s", source, reason)
    return UpdateResult(ok=True, ipos=ipos, failed=failed)
