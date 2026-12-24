"""The evening nudge (SPEC 9): the bedtime reminder, 30 minutes before bed, also says what's
still open today (to-dos, habits, the Inbox, no expense logged, no journal) and offers
Close the day. One push a night: with nothing open it's just "Time to wind down"."""

from datetime import date, datetime, timedelta

from sqlalchemy import func, select

from app.habits.models import HabitLogRow, HabitRow, HabitSkipRow
from app.habits.service import rule_of
from app.inbox.models import InboxItemRow
from app.journal.models import JournalEntryRow
from app.money.models import AccountRow, TransactionRow
from app.profiles.schemas import Targets
from app.reminders.registry import Due, Tick, reminder_source
from app.todos.models import TodoRow

BEDTIME_LEAD_MIN = 30
# A bedtime after midnight (say 00:30) still closes the day before.
DAY_ROLLS_AT = timedelta(hours=4)


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


async def open_items(tick: Tick, day: date) -> list[str]:
    """What's still open on `day`, as short phrases; empty when the day is wrapped up."""
    s, uid = tick.session, tick.user_id
    out: list[str] = []
    todos = await s.scalar(
        select(func.count()).where(
            TodoRow.user_id == uid,
            TodoRow.date == day,
            TodoRow.done_at.is_(None),
            TodoRow.dismissed_at.is_(None),
        )
    )
    if todos:
        out.append(f"{_plural(todos, 'to-do')} open")

    habits = (
        await s.scalars(
            select(HabitRow).where(HabitRow.user_id == uid, HabitRow.archived.is_(False))
        )
    ).all()
    if habits:
        counts = dict(
            (
                await s.execute(
                    select(HabitLogRow.habit_id, HabitLogRow.count).where(
                        HabitLogRow.user_id == uid, HabitLogRow.log_date == day
                    )
                )
            ).all()
        )
        skipped = set(
            (
                await s.scalars(
                    select(HabitSkipRow.habit_id).where(
                        HabitSkipRow.user_id == uid, HabitSkipRow.day == day
                    )
                )
            ).all()
        )
        left = sum(
            1
            for h in habits
            if h.frequency != "weekly_count"
            and rule_of(h).scheduled(day)
            and h.id not in skipped
            and counts.get(h.id, 0) < h.target_count
        )
        if left:
            out.append(f"{_plural(left, 'habit')} left")

    inbox = await s.scalar(
        select(func.count()).where(InboxItemRow.user_id == uid, InboxItemRow.sorted_to.is_(None))
    )
    if inbox:
        out.append(f"{inbox} in the Inbox")

    # Only for someone who tracks money at all.
    if await s.scalar(select(func.count()).where(AccountRow.user_id == uid)):
        spent = await s.scalar(
            select(func.count()).where(
                TransactionRow.user_id == uid,
                TransactionRow.date == day,
                TransactionRow.kind == "expense",
            )
        )
        if not spent:
            out.append("no expense logged today")

    written = await s.scalar(
        select(func.count()).where(
            JournalEntryRow.user_id == uid, JournalEntryRow.entry_date == day
        )
    )
    if not written:
        out.append("journal not written")
    return out


@reminder_source
async def evening_nudge(tick: Tick) -> list[Due]:
    targets = Targets.model_validate(tick.profile.targets or {})
    first = tick.hi.astimezone(tick.tz).date()
    for d in (first, first + timedelta(days=1)):  # a 00:10 bedtime fires at 23:40 the day before
        bed = datetime.combine(d, targets.bedtime, tick.tz)
        due = Due(
            "bedtime",
            tick.user_id,
            bed,
            BEDTIME_LEAD_MIN,
            "Bedtime in 30 minutes",
            "Time to wind down.",
            "/health",
        )
        if not tick.fires(due):
            continue
        items = await open_items(tick, (bed - DAY_ROLLS_AT).date())
        if not items:
            return [due]
        body = " · ".join(items)
        return [
            Due(
                "bedtime",
                tick.user_id,
                bed,
                BEDTIME_LEAD_MIN,
                "Close the day? Bedtime in 30 min",
                body[0].upper() + body[1:] + ".",
                "/close-day",
            )
        ]
    return []
