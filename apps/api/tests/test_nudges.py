"""Notification rules (quiet hours, focus hold, kinds switched off) and the planning nudges."""

import datetime as dt
from collections.abc import Awaitable, Callable
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select, update

from app.blocks.models import TimeBlockRow
from app.core import db
from app.habits.models import HabitLogRow, HabitRow
from app.planning.models import DayPlanRow, WeeklyPlanRow
from app.pomodoro.models import FocusAlarmRow
from app.profiles.models import ProfileRow
from app.profiles.schemas import Targets
from app.reminders import nudges
from app.reminders.models import ReminderSnoozeRow
from app.reminders.policy import quiet_until
from app.reminders.registry import Due, Tick
from app.todos.models import TodoRow
from tests.conftest import Headers, NewUser
from tests.test_reminders import FakeBot, FakePush, bot, push, secrets, subscribe, user_id

__all__ = ["bot", "push", "secrets"]  # fixtures used by name below
IST = ZoneInfo("Asia/Kolkata")
SUNDAY = dt.date(2026, 12, 27)
CRON = {"Authorization": "Bearer cron-test"}


# ---------- quiet hours ----------


def test_quiet_hours_run_from_bedtime_to_wake_up() -> None:
    targets = Targets(bedtime=dt.time(23, 0), wake_time=dt.time(7, 0))
    at = lambda h, m=0, d=24: dt.datetime(2026, 12, d, h, m, tzinfo=IST)  # noqa: E731
    assert quiet_until(targets, at(22, 59)) is None
    assert quiet_until(targets, at(23, 30)) == at(7, d=25)  # held until tomorrow's wake-up
    assert quiet_until(targets, at(3, 0)) == at(7)
    assert quiet_until(targets, at(7, 0)) is None
    late = Targets(bedtime=dt.time(1, 0), wake_time=dt.time(9, 0))  # bedtime after midnight
    assert quiet_until(late, at(0, 30)) is None
    assert quiet_until(late, at(2, 0)) == at(9)


# ---------- nudges, at fixed times ----------


async def _tick(
    me: Headers, client: AsyncClient, at: dt.datetime
) -> tuple[Tick, Callable[[], Awaitable[None]]]:
    await client.get("/api/me", headers=me)
    session = db.get_sessionmaker()()
    profile = await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user_id(me)))
    assert profile is not None
    return Tick(session, profile, at - dt.timedelta(minutes=5), at), session.close


async def _add(*rows: object) -> None:
    async with db.get_sessionmaker()() as session, session.begin():
        session.add_all(rows)


async def run(
    me: Headers,
    client: AsyncClient,
    source: Callable[[Tick], Awaitable[list[Due]]],
    at: dt.datetime,
) -> list[Due]:
    tick, close = await _tick(me, client, at)
    try:
        return [d for d in await source(tick) if tick.fires(d)]
    finally:
        await close()


@pytest.mark.anyio
async def test_focus_block_opens_focus_on_its_task(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    uid = user_id(me)
    todo = TodoRow(user_id=uid, title="Graphs", date=SUNDAY, source="own")
    await _add(todo)
    await _add(
        TimeBlockRow(
            user_id=uid,
            date=SUNDAY,
            start_time=dt.time(9),
            end_time=dt.time(10, 30),
            title="Graphs",
            kind="focus",
            todo_id=todo.id,
        ),
        TimeBlockRow(
            user_id=uid,
            date=SUNDAY,
            start_time=dt.time(9),
            end_time=dt.time(10),
            title="Groceries",
            kind="errands",
        ),
    )
    [due] = await run(
        me, client, nudges.block_starts, dt.datetime.combine(SUNDAY, dt.time(9, 2), IST)
    )
    assert due.title == "Focus block: Graphs"
    assert due.body == "9:00 am to 10:30 am. Tap to start the timer."
    assert due.url == f"/focus?todo={todo.id}"
    # Any other block rings 10 minutes before.
    [early] = await run(
        me, client, nudges.block_starts, dt.datetime.combine(SUNDAY, dt.time(8, 52), IST)
    )
    assert (early.title, early.body, early.url) == (
        "Groceries",
        "9:00 am to 10:00 am.",
        "/today",
    )


@pytest.mark.anyio
async def test_a_block_doesnt_ring_twice_or_for_a_moved_todo(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    uid = user_id(me)
    timed = TodoRow(user_id=uid, title="A", date=SUNDAY, source="own", time=dt.time(9))
    moved = TodoRow(user_id=uid, title="B", date=SUNDAY + dt.timedelta(days=1), source="own")
    await _add(timed, moved)
    at = {"start_time": dt.time(9), "end_time": dt.time(10), "kind": "focus"}
    await _add(
        TimeBlockRow(user_id=uid, date=SUNDAY, title="A", todo_id=timed.id, **at),
        TimeBlockRow(user_id=uid, date=SUNDAY, title="B", todo_id=moved.id, **at),
    )
    nine = dt.datetime.combine(SUNDAY, dt.time(9, 2), IST)
    assert await run(me, client, nudges.block_starts, nine) == []


@pytest.mark.anyio
async def test_plan_my_day_only_until_planned(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    at = dt.datetime.combine(SUNDAY, dt.time(8, 1), IST)  # wake-up 7:00 + 1 hour
    [due] = await run(me, client, nudges.plan_my_day, at)
    assert due.url == "/plan-day"
    await _add(DayPlanRow(user_id=user_id(me), date=SUNDAY, planned_at=dt.datetime.now(dt.UTC)))
    assert await run(me, client, nudges.plan_my_day, at) == []


@pytest.mark.anyio
async def test_midday_check_names_the_next_top_item(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    uid = user_id(me)
    done = TodoRow(
        user_id=uid,
        title="Mock interview",
        date=SUNDAY,
        source="own",
        done_at=dt.datetime.now(dt.UTC),
    )
    nxt = TodoRow(user_id=uid, title="System design", date=SUNDAY, source="own")
    last = TodoRow(user_id=uid, title="Tidy desk", date=SUNDAY, source="own")
    await _add(done, nxt, last)
    await _add(
        DayPlanRow(
            user_id=uid,
            date=SUNDAY,
            top_three=[done.id, nxt.id, last.id],
            planned_at=dt.datetime.now(dt.UTC),
        )
    )
    [due] = await run(
        me, client, nudges.midday_check, dt.datetime.combine(SUNDAY, dt.time(13, 1), IST)
    )
    assert (due.title, due.body) == ("1 of 3 top items done", "Next: System design")


@pytest.mark.anyio
async def test_streak_at_risk_after_seven_days(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    uid = user_id(me)
    long, short = (
        HabitRow(user_id=uid, name="Meditate", start_date=SUNDAY - dt.timedelta(days=30)),
        HabitRow(user_id=uid, name="Stretch", start_date=SUNDAY - dt.timedelta(days=30)),
    )
    await _add(long, short)
    logs = [
        HabitLogRow(user_id=uid, habit_id=long.id, log_date=SUNDAY - dt.timedelta(days=d))
        for d in range(1, 13)
    ]
    logs += [
        HabitLogRow(user_id=uid, habit_id=short.id, log_date=SUNDAY - dt.timedelta(days=d))
        for d in range(1, 4)
    ]
    await _add(*logs)
    [due] = await run(
        me, client, nudges.streaks_at_risk, dt.datetime.combine(SUNDAY, dt.time(20, 1), IST)
    )
    assert due.title == "Your 12-day Meditate streak ends tonight"  # Stretch (3 days) isn't at risk
    assert due.ref == ("habit", long.id)  # one habit: Done ticks it


@pytest.mark.anyio
async def test_sunday_planning_until_next_week_is_locked(
    client: AsyncClient, new_user: NewUser
) -> None:
    me = await new_user()
    at = dt.datetime.combine(SUNDAY, dt.time(18, 1), IST)
    [due] = await run(me, client, nudges.sunday_planning, at)
    assert due.url == "/week-plan"
    assert (
        await run(me, client, nudges.sunday_planning, at - dt.timedelta(days=1)) == []
    )  # Saturday
    next_monday = SUNDAY + dt.timedelta(days=1)
    await _add(
        WeeklyPlanRow(
            user_id=user_id(me), week_start=next_monday, locked_at=dt.datetime.now(dt.UTC)
        )
    )
    assert await run(me, client, nudges.sunday_planning, at) == []


# ---------- held and switched-off reminders, through the cron ----------


async def _timed(me: Headers, client: AsyncClient) -> dt.datetime:
    profile = (await client.get("/api/me", headers=me)).json()
    now = dt.datetime.now(ZoneInfo(profile["timezone"])).replace(second=0, microsecond=0)
    if now.hour < 2 or now.hour >= 22:
        pytest.skip("too close to midnight for these windows")
    return now


@pytest.mark.anyio
async def test_a_focus_session_holds_reminders_until_it_ends(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    me = await new_user()
    now = await _timed(me, client)
    await subscribe(client, me, "https://push.example/focus-hold")
    uid = user_id(me)
    ends = dt.datetime.now(dt.UTC) + dt.timedelta(minutes=20)
    soon = now + dt.timedelta(minutes=5)
    await _add(
        TodoRow(user_id=uid, title="Call bank", date=soon.date(), time=soon.time(), source="own"),
        FocusAlarmRow(user_id=uid, fire_at=ends, title="Focus done ✓", body="", kind="focus"),
    )
    await client.post("/api/cron/reminders", headers=CRON)
    assert not any(m.title == "Call bank" for m in push.sent)
    async with db.get_sessionmaker()() as session, session.begin():
        [held] = (
            await session.scalars(select(ReminderSnoozeRow).where(ReminderSnoozeRow.user_id == uid))
        ).all()
        assert held.fire_at == ends and held.source == "todo"
        # The session ends.
        await session.execute(
            update(ReminderSnoozeRow)
            .where(ReminderSnoozeRow.id == held.id)
            .values(fire_at=dt.datetime.now(dt.UTC) - dt.timedelta(minutes=1))
        )
        await session.execute(
            delete(FocusAlarmRow).where(FocusAlarmRow.user_id == uid)  # seen on screen
        )
    await client.post("/api/cron/reminders", headers=CRON)
    [late] = [m for m in push.sent if m.title == "Call bank"]
    assert late.done  # still tickable from the lock screen


@pytest.mark.anyio
async def test_quiet_hours_hold_habits_but_not_timed_todos_and_kinds_can_be_off(
    client: AsyncClient, new_user: NewUser, secrets: None, push: FakePush, bot: FakeBot
) -> None:
    quiet, off = await new_user(), await new_user()
    now = await _timed(quiet, client)
    soon = now + dt.timedelta(minutes=5)
    for me in (quiet, off):
        profile = (await client.get("/api/me", headers=me)).json()
        if me is quiet:  # now is between bedtime and wake-up
            profile["targets"]["bedtime"] = (now - dt.timedelta(hours=1)).time().isoformat()
            profile["targets"]["wake_time"] = (now + dt.timedelta(hours=1)).time().isoformat()
        else:
            profile["notify"]["habits"] = False
        assert (await client.put("/api/me", headers=me, json=profile)).status_code == 200
        await subscribe(client, me, f"https://push.example/quiet-{user_id(me)}")
        uid = user_id(me)
        await _add(
            TodoRow(
                user_id=uid, title=f"Pills {uid}", date=soon.date(), time=soon.time(), source="own"
            ),
            HabitRow(
                user_id=uid, name=f"Floss {uid}", remind_at=soon.time(), start_date=now.date()
            ),
        )
    await client.post("/api/cron/reminders", headers=CRON)
    titles = {m.title for m in push.sent}
    q, o = user_id(quiet), user_id(off)
    assert f"Pills {q}" in titles and f"Floss {q}" not in titles  # habit waits for the morning
    assert f"Pills {o}" in titles and f"Floss {o}" not in titles  # habits switched off
    async with db.get_sessionmaker()() as session:
        held = (
            await session.scalars(
                select(ReminderSnoozeRow).where(ReminderSnoozeRow.user_id.in_([q, o]))
            )
        ).all()
    assert [(UUID(str(h.user_id)), h.title) for h in held] == [(q, f"Floss {q}")]
    wake = dt.datetime.combine(now.date(), (now + dt.timedelta(hours=1)).time(), now.tzinfo)
    assert held[0].fire_at == wake
