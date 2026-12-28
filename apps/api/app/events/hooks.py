"""Where events show up besides their own API: the calendar, Needs attention,
Coming up, reminders and quick add."""

from datetime import date, datetime, time, timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.calendar.schemas import CalendarItem
from app.calendar.sources import calendar_source
from app.events.schemas import EventCreate, EventOccurrence
from app.events.service import EventService
from app.goals.periods import days
from app.quick_add.savers import SaveContext, saver
from app.quick_add.schemas import QuickAddPreview
from app.reminders.registry import Due, Tick, reminder_source
from app.today.attention import attention_source
from app.today.coming import coming_source
from app.today.schemas import AttentionItem, ComingItem

ALL_DAY_AT = time(9, 0)  # all-day reminders count back from 9 am on the day
GIFT_DAYS = 7


def _when(o: EventOccurrence, today: date) -> str:
    days = (o.date - today).days
    return "Today" if days == 0 else "Tomorrow" if days == 1 else f"In {days} days"


def days_of(o: EventOccurrence, lo: date, hi: date) -> list[date]:
    """The days it shows on. Something overnight, under 24 hours, stays on its first day."""
    if o.until is None or (
        o.time and o.end_time and (o.until - o.date).days == 1 and o.end_time <= o.time
    ):
        return [o.date] if lo <= o.date <= hi else []
    return days(max(o.date, lo), min(o.until, hi))


def _label(o: EventOccurrence) -> str:
    if o.kind == "birthday" and o.years:
        return f"Turns {o.years}"
    if o.kind == "anniversary" and o.years:
        return f"{o.years} years"
    if o.time and o.end_time:
        return f"{o.time:%H:%M} to {o.end_time:%H:%M}"
    return o.time.strftime("%H:%M") if o.time else o.kind.capitalize()


@calendar_source
async def calendar(
    session: AsyncSession, user_id: UUID, start: date, end: date
) -> list[CalendarItem]:
    return [
        CalendarItem(
            kind="event" if o.kind == "reminder" else o.kind,
            ref_id=o.id,
            title=o.title,
            date=day,
            time=o.time if day == o.date else None,
            end_time=o.end_time if day == o.date and o.until is None else None,
            movable=o.rrule is None and o.until is None,
            href=f"/calendar?view=day&date={day}&event={o.id}",
        )
        for o in await EventService(session, user_id).between(start, end, running=True)
        for day in days_of(o, start, end)
    ]


@attention_source
async def gifts(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    """Birthdays in the next week without a gift sorted."""
    soon = await EventService(session, user_id).between(today, today + timedelta(days=GIFT_DAYS))
    return [
        AttentionItem(
            title=f"{o.title}: {_when(o, today).lower()}",
            meta="No gift yet",
            area="Family",
            href=f"/calendar?view=day&date={o.date}",
            tone="coral",
        )
        for o in soon
        if o.kind == "birthday" and not o.gift_sorted
    ]


@coming_source
async def coming(
    session: AsyncSession, user_id: UUID, today: date, until: date
) -> list[ComingItem]:
    return [
        ComingItem(
            title=o.title,
            date=o.date,
            meta=f"{_when(o, today)} · {_label(o)}",
            kind=o.kind,
            href=f"/calendar?view=day&date={o.date}",
        )
        for o in await EventService(session, user_id).between(today, until)
    ]


@reminder_source
async def reminders(tick: Tick) -> list[Due]:
    tz = tick.tz
    start = tick.lo.astimezone(tz).date()
    # Offsets reach back up to 30 days, so look that far ahead.
    found = await EventService(tick.session, tick.user_id).between(
        start, start + timedelta(days=31)
    )
    out = []
    for o in found:
        at = datetime.combine(o.date, o.time or ALL_DAY_AT, tz)
        for offset in o.remind_offsets:
            due = Due(
                source="event",
                source_id=o.id,
                occurrence=at,
                offset=offset,
                title=o.title,
                body=_body(o, offset),
                url=f"/calendar?view=day&date={o.date}",
            )
            if tick.fires(due):
                out.append(due)
    return out


def _body(o: EventOccurrence, offset: int) -> str:
    if offset == 0:
        return f"Now · {_label(o)}" if o.time else f"Today · {_label(o)}"
    days, rest = divmod(offset, 1440)
    if days and not rest:
        lead = "Tomorrow" if days == 1 else f"In {days} days"
    else:
        lead = f"In {offset // 60} h" if offset >= 60 else f"In {offset} min"
    return f"{lead} · {_label(o)}"


@saver("event")
async def save_event(ctx: SaveContext, p: QuickAddPreview) -> UUID | None:
    if p.date is None:
        return None  # no date: the Inbox
    event = await EventService(ctx.session, ctx.user_id).create(
        EventCreate(
            title=p.title,
            kind=p.event_kind or "event",
            start_date=p.date,
            time=p.time,
            rrule=p.rrule,
        )
    )
    return event.id
