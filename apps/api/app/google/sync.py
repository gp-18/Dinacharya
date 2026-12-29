"""Two-way sync with the main Google calendar (SPEC 3.3).

Pull first: Google lists what changed since the last sync token. Then push: every event
whose `updated_at` isn't what the link last saw, and every deletion still waiting. Each step
is its own short transaction that locks the user's link row, so a run that stops half-way
(a time limit, an outage) loses nothing and two runs can't trip over each other.
"""

import datetime as dt
import logging
import time
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_sessionmaker
from app.events.models import EventRow
from app.events.service import default_offsets
from app.google import mapping
from app.google.client import GoogleApi, GoogleError, Item, SignedOutError
from app.google.models import GoogleEventRow, GoogleLinkRow
from app.google.oauth import unseal
from app.profiles.models import ProfileRow

logger = logging.getLogger(__name__)

HISTORY = dt.timedelta(days=90)  # the first sync, both ways, goes back this far

SIGNED_OUT = "Google signed Dinacharya out. Connect again to keep syncing."
API_OFF = "Turn on the Google Calendar API in your Google Cloud project, then sync again."
BUSY = "Google didn't answer properly. It tries again every 5 minutes."


async def sync(google: GoogleApi, user_id: UUID, *, pull: bool = True, seconds: float = 20) -> bool:
    """One run for one user. True if anything here changed."""
    return await _Run(google, user_id, time.monotonic() + seconds).run(pull)


async def linked_users() -> list[UUID]:
    async with get_sessionmaker()() as s:
        found = await s.scalars(
            select(GoogleLinkRow.user_id).where(GoogleLinkRow.signed_out.is_(False))
        )
        return list(found)


class _Run:
    def __init__(self, google: GoogleApi, user_id: UUID, deadline: float) -> None:
        self.google = google
        self.user_id = user_id
        self.deadline = deadline
        self.access = ""
        self.zone = "UTC"
        self.changed = False

    async def run(self, pull: bool) -> bool:
        async with get_sessionmaker()() as s:
            async with s.begin():
                link = await self._link(s)
                if link is None or link.signed_out:
                    return False
                sealed, sync_token = link.refresh_token, link.sync_token
                self.zone = (
                    await s.scalar(
                        select(ProfileRow.timezone).where(ProfileRow.user_id == self.user_id)
                    )
                    or "UTC"
                )
            problem, signed_out = None, False
            try:
                self.access = await self.google.access(unseal(self.google, sealed))
                if pull:
                    await self._pull(s, sync_token)
                while time.monotonic() < self.deadline and await self._push_one(s):
                    pass
            except SignedOutError:
                problem, signed_out = SIGNED_OUT, True
            except GoogleError as exc:
                logger.warning("Google Calendar sync stopped: %s", exc)
                problem = API_OFF if exc.setup else BUSY
            async with s.begin():
                values: dict[str, Any] = {"problem": problem, "signed_out": signed_out}
                if pull and problem is None:
                    values["synced_at"] = func.now()
                # Only if it's still the same sign-in: it may have been replaced meanwhile.
                await s.execute(
                    update(GoogleLinkRow)
                    .where(
                        GoogleLinkRow.user_id == self.user_id,
                        GoogleLinkRow.refresh_token == sealed,
                    )
                    .values(**values)
                )
        return self.changed

    async def _link(self, s: AsyncSession) -> GoogleLinkRow | None:
        return await s.scalar(
            select(GoogleLinkRow)
            .where(GoogleLinkRow.user_id == self.user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    # ---------- Google → here ----------

    async def _pull(self, s: AsyncSession, sync_token: str | None) -> None:
        since = dt.datetime.now(dt.UTC) - HISTORY
        full = {"timeMin": since.isoformat(timespec="seconds").replace("+00:00", "Z")}
        try:
            items, token = await self._changes({"syncToken": sync_token} if sync_token else full)
            first = sync_token is None
        except GoogleError as exc:
            if exc.status != 410:
                raise
            items, token = await self._changes(full)  # the token got too old: start over
            first = True
        async with s.begin():
            link = await self._link(s)
            if link is None or link.sync_token != sync_token:
                return  # another run took these changes, or it was disconnected
            link.sync_token = token
            if items or await self._moved_zone(s):
                self.changed |= await _Pull(self, s, first).apply(items)

    async def _changes(self, params: dict[str, str]) -> tuple[list[Item], str | None]:
        items: list[Item] = []
        page: Item = {}
        while True:
            more = {"pageToken": page["nextPageToken"]} if page else {}
            page = await self.google.list(self.access, **params, **more)
            items += page.get("items") or []
            if not page.get("nextPageToken"):
                return items, page.get("nextSyncToken")

    async def _moved_zone(self, s: AsyncSession) -> bool:
        """The user changed their time zone: one-off events follow it."""
        found = await s.scalar(
            select(EventRow.id)
            .where(
                EventRow.user_id == self.user_id,
                EventRow.tz != self.zone,
                EventRow.rrule.is_(None),
            )
            .limit(1)
        )
        return found is not None

    # ---------- here → Google ----------

    async def _push_one(self, s: AsyncSession) -> bool:
        """Send one waiting deletion or change. False when nothing is waiting."""
        async with s.begin():
            link = await self._link(s)
            if link is None:
                return False
            waiting = await s.scalar(
                select(GoogleEventRow)
                .where(GoogleEventRow.user_id == self.user_id, GoogleEventRow.event_id.is_(None))
                .limit(1)
            )
            if waiting is not None:
                await self._push_deletion(s, waiting)
                return True
            since = (dt.datetime.now(dt.UTC) - HISTORY).date()
            found = (
                await s.execute(
                    select(EventRow, GoogleEventRow)
                    .outerjoin(GoogleEventRow, GoogleEventRow.event_id == EventRow.id)
                    .where(
                        EventRow.user_id == self.user_id,
                        or_(
                            # Never sent: only what's recent, repeating or still to come.
                            GoogleEventRow.id.is_(None)
                            & (
                                EventRow.rrule.is_not(None)
                                | (func.coalesce(EventRow.end_date, EventRow.start_date) >= since)
                            ),
                            GoogleEventRow.id.is_not(None)
                            & GoogleEventRow.seen_at.is_distinct_from(EventRow.updated_at),
                        ),
                    )
                    .order_by(EventRow.updated_at)
                    .limit(1)
                    .with_for_update(of=EventRow)
                    .execution_options(populate_existing=True)
                )
            ).first()
            if found is None:
                return False
            await self._push_event(s, link, found[0], found[1])
            return True

    async def _push_deletion(self, s: AsyncSession, known: GoogleEventRow) -> None:
        try:
            await self.google.delete(self.access, known.google_id)
        except GoogleError as exc:
            if isinstance(exc, SignedOutError) or not (exc.gone or exc.refused):
                raise
        # The occurrences of a series that were moved on their own go with it.
        await remove_series(s, self.user_id, known.google_id)
        await s.delete(known)

    async def _push_event(
        self, s: AsyncSession, link: GoogleLinkRow, row: EventRow, known: GoogleEventRow | None
    ) -> None:
        if row.time and not row.tz:
            row.tz = self.zone  # from now on it's a moment, the same one on both sides
        fields = mapping.fields_of(row, self.zone)
        try:
            if known is not None:
                body = mapping.to_google(fields, known.base, row.skip_dates)
                if body:
                    try:
                        await self.google.patch(self.access, known.google_id, body)
                    except GoogleError as exc:
                        if not exc.gone:
                            raise
                        await s.delete(known)  # deleted there, changed here since: it stays
                        await s.flush()
                        known = None
            if known is None:
                known = GoogleEventRow(user_id=self.user_id, event_id=row.id, base={})
                known.google_id = row.id.hex  # our own id, so sending it twice can't add two
                await self._insert(row, fields)
                s.add(known)
            known.base = {**_extras(known.base), **fields}
        except GoogleError as exc:
            if isinstance(exc, SignedOutError) or not exc.refused:
                raise
            logger.warning("Google refused an event: %s", exc)
            link.notice = (
                f"Google didn't accept a change to “{row.title[:100]}”, so its version was kept."
            )
            if known is None or not known.base:
                link.notice = f"Google didn't accept “{row.title[:100]}”, so it's only here."
                known = known or GoogleEventRow(user_id=self.user_id, event_id=row.id)
                known.google_id, known.base = row.id.hex, {}
                s.add(known)
            else:
                await self._take_back(row, known)
        await s.flush()
        await s.refresh(row, ["updated_at"])
        known.seen_at = row.updated_at

    async def _insert(self, row: EventRow, fields: mapping.Fields) -> None:
        body = mapping.to_google(fields, None, row.skip_dates)
        try:
            await self.google.insert(self.access, {"id": row.id.hex, **body})
        except GoogleError as exc:
            if exc.status != 409:
                raise
            # Sent before (or deleted there): make that one match and bring it back.
            await self.google.patch(self.access, row.id.hex, {**body, "status": "confirmed"})

    async def _take_back(self, row: EventRow, known: GoogleEventRow) -> None:
        """Google won't have this change (an event someone else runs, say): undo it here."""
        item = await self.google.get(self.access, known.google_id)
        try:
            fields = mapping.from_google(item, self.zone).fields
        except (KeyError, ValueError):
            return  # not something events here can show: leave ours as it is
        mapping.apply(row, fields)
        known.base = {**_extras(known.base), **fields}
        self.changed = True


def _extras(base: dict[str, Any]) -> dict[str, Any]:
    return {k: base[k] for k in ("series", "original", "google_type") if k in base}


async def remove_series(s: AsyncSession, user_id: UUID, google_id: str) -> None:
    """Delete the events here that were single occurrences of a Google series."""
    of_series = (
        GoogleEventRow.user_id == user_id,
        GoogleEventRow.base["series"].astext == google_id,
    )
    ids = [i for i in await s.scalars(select(GoogleEventRow.event_id).where(*of_series)) if i]
    await s.execute(delete(GoogleEventRow).where(*of_series))
    if ids:
        await s.execute(delete(EventRow).where(EventRow.user_id == user_id, EventRow.id.in_(ids)))


@dataclass
class _Known:
    link: GoogleEventRow
    row: EventRow | None  # None: deleted here, Google hasn't heard yet
    waiting: bool  # changed here since the last sync


@dataclass
class _Pull:
    """Writes one batch of Google's changes."""

    run: _Run
    s: AsyncSession
    first: bool  # a full list, not just the changes
    known: dict[str, _Known] = field(default_factory=dict)
    loose: dict[UUID, EventRow] = field(default_factory=dict)  # events with no link yet
    touched: set[UUID] = field(default_factory=set)

    async def apply(self, items: list[Item]) -> bool:
        await self._load()
        for item in items:  # whole events first: their moved occurrences refer to them
            if "recurringEventId" not in item:
                await self._event(item)
        for item in items:
            if "recurringEventId" in item:
                await self._occurrence(item)
        self._follow_zone()
        await self.s.flush()
        if self.touched:
            # Written by this sync, so not a change to send back.
            await self.s.execute(
                update(GoogleEventRow)
                .where(
                    GoogleEventRow.event_id == EventRow.id,
                    GoogleEventRow.event_id.in_(self.touched),
                )
                .values(seen_at=EventRow.updated_at)
                .execution_options(synchronize_session=False)
            )
        return bool(self.touched)

    async def _load(self) -> None:
        mine = select(EventRow).where(EventRow.user_id == self.run.user_id).with_for_update()
        fresh = {"populate_existing": True}
        rows = {r.id: r for r in await self.s.scalars(mine.execution_options(**fresh))}
        links = select(GoogleEventRow).where(GoogleEventRow.user_id == self.run.user_id)
        for link in await self.s.scalars(links.execution_options(**fresh)):
            row = rows.pop(link.event_id, None) if link.event_id else None
            waiting = row is not None and row.updated_at != link.seen_at
            self.known[link.google_id] = _Known(link, row, waiting)
        self.loose = rows

    async def _event(self, item: Item) -> None:
        known = self.known.get(item["id"])
        if known and known.row is None:
            return  # deleted here
        if item.get("status") == "cancelled" or mapping.declined(item):
            if known:
                await self._remove(known)
            return
        await self._save(item, known)

    async def _occurrence(self, item: Item) -> None:
        """One occurrence of a series moved, changed or cancelled on its own."""
        series = self.known.get(item["recurringEventId"])
        if series and series.row is None:
            return
        zone = (series.row.tz if series and series.row else None) or self.run.zone
        day = mapping.original_day(item, zone)
        known = self.known.get(item["id"])
        if item.get("status") == "cancelled" or mapping.declined(item):
            if known:
                await self._remove(known)
        elif known is None or known.row is not None:
            await self._save(
                item, known, {"series": item["recurringEventId"], "original": day.isoformat()}
            )
        if series and series.row and day not in series.row.skip_dates:
            series.row.skip_dates = sorted([*series.row.skip_dates, day])
            self._mark(series)

    async def _save(
        self, item: Item, known: _Known | None, extras: dict[str, Any] | None = None
    ) -> None:
        if not mapping.wanted(item):
            return
        try:
            incoming = mapping.from_google(item, self.run.zone)
        except (KeyError, ValueError, OverflowError):
            logger.info("A Google event can't be shown here", exc_info=True)
            return
        base = {**incoming.fields, **(extras or {})}
        if item.get("eventType") == "birthday":
            base["google_type"] = "birthday"
        if known is None:
            await self._add(item["id"], incoming, base)
            return
        row = known.row
        assert row is not None  # noqa: S101  (callers skip events deleted here)
        old = known.link.base
        known.link.base = base
        if known.waiting and not _newer(item, row):
            return  # changed here after it changed there: this side is sent next
        same = mapping.fields_of(row, self.run.zone) == incoming.fields
        skips = incoming.skips
        if incoming.fields["rrule"]:
            if mapping.schedule_changed(old, incoming.fields) and not self.first:
                skips = await self._skips(item, incoming, row)
            else:
                skips = sorted({*skips, *row.skip_dates})
        if same and skips == row.skip_dates:
            return
        mapping.apply(row, incoming.fields)
        row.skip_dates = skips
        known.waiting = False
        self._mark(known)

    async def _add(self, google_id: str, incoming: mapping.Incoming, base: dict[str, Any]) -> None:
        f = incoming.fields
        twin = next((r for r in self.loose.values() if r.id.hex == google_id), None)
        if twin is None and self.first:  # typed into both before they were connected
            twin = next((r for r in self.loose.values() if _alike(r, f, self.run.zone)), None)
        if twin is None:
            row = EventRow(id=uuid4(), user_id=self.run.user_id)
            mapping.apply(row, f)
            # Timed events ring like the ones made here; all-day ones (holidays) stay quiet.
            row.remind_offsets = default_offsets(timed=True) if row.time else []
            self.s.add(row)
        else:
            row = self.loose.pop(twin.id)
            if row.end_time is None and row.time:
                row.end_date, row.end_time = mapping.end_of(f)
        row.skip_dates = sorted({*(row.skip_dates or []), *incoming.skips})
        await self.s.flush()
        link = GoogleEventRow(user_id=self.run.user_id, event_id=row.id, google_id=google_id)
        link.base = base
        self.s.add(link)
        known = _Known(link, row, waiting=twin is not None)
        self.known[google_id] = known
        self._mark(known)

    async def _skips(self, item: Item, incoming: mapping.Incoming, row: EventRow) -> list[dt.date]:
        """After a new schedule, ask which occurrences are still moved or cancelled."""
        if "iCalUID" not in item:
            return sorted({*incoming.skips, *row.skip_dates})
        page = await self.run.google.list(self.run.access, iCalUID=item["iCalUID"])
        zone = incoming.fields["tz"] or self.run.zone
        days = {
            mapping.original_day(i, zone)
            for i in page.get("items") or []
            if i.get("recurringEventId") == item["id"] and "originalStartTime" in i
        }
        return sorted({*incoming.skips, *days})

    async def _remove(self, known: _Known) -> None:
        link, row = known.link, known.row
        self.known.pop(link.google_id, None)
        self.run.changed = True
        await self.s.delete(link)
        await self.s.flush()
        if row is not None:
            await self.s.delete(row)
        for other in [
            k for k in self.known.values() if k.link.base.get("series") == link.google_id
        ]:
            await self._remove(other)

    def _follow_zone(self) -> None:
        zone = self.run.zone
        for known in self.known.values():
            row = known.row
            if row is None or not row.time or not row.tz or row.rrule or row.tz == zone:
                continue
            mapping.rezone(row, zone)
            if not known.waiting:
                known.link.base = {**_extras(known.link.base), **mapping.fields_of(row, zone)}
            self._mark(known)

    def _mark(self, known: _Known) -> None:
        if known.row is not None and not known.waiting:
            self.touched.add(known.row.id)


def _newer(item: Item, row: EventRow) -> bool:
    updated = item.get("updated")
    return updated is not None and dt.datetime.fromisoformat(updated) > row.updated_at


def _alike(row: EventRow, f: mapping.Fields, zone: str) -> bool:
    mine = mapping.fields_of(row, zone)
    return (
        mine["title"].casefold() == f["title"].casefold()
        and all(mine[k] == f[k] for k in ("start_date", "time"))
        and bool(mine["rrule"]) == bool(f["rrule"])
    )
