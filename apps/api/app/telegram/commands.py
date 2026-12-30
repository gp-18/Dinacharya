"""Bot commands (SPEC 3.15). Areas add their own with @command (Money adds /spent)."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow
from app.quick_add.savers import SaveContext
from app.quick_add.service import save
from app.telegram.journal import journal_day, write_journal
from app.todos.schemas import TodoDay, TodoUpdate
from app.todos.service import TodoService


@dataclass(frozen=True, slots=True)
class BotContext:
    session: AsyncSession
    profile: ProfileRow
    today: date


Handler = Callable[[BotContext, str], Awaitable[str]]
COMMANDS: dict[str, tuple[Handler, str]] = {}


def command(name: str, help_text: str) -> Callable[[Handler], Handler]:
    def register(fn: Handler) -> Handler:
        COMMANDS[name] = (fn, help_text)
        return fn

    return register


async def handle_text(ctx: BotContext, text: str) -> str:
    text = text.strip()
    if text.startswith("/"):
        name, _, args = text[1:].partition(" ")
        entry = COMMANDS.get(name.split("@")[0].lower())
        if entry is None:
            return "I don't know that command. Send /help for the list."
        return await entry[0](ctx, args.strip())
    result = await save(SaveContext(ctx.session, ctx.profile.user_id, ctx.today), text, "telegram")
    p = result.preview
    if result.saved_as == "inbox":
        return f"Saved to your Inbox: {text}"
    when = f" on {p.date:%a %d %b}" if p.date and p.date != ctx.today else ""
    at = f" at {p.time:%H:%M}" if p.time else ""
    return f"Added {result.saved_as}: {p.title}{when}{at}"


async def _today_list(ctx: BotContext) -> TodoDay:
    return await TodoService(ctx.session, ctx.profile.user_id, ctx.today).day(ctx.today)


@command("today", "today's plan, numbered")
async def today(ctx: BotContext, args: str) -> str:
    day = await _today_list(ctx)
    items = day.items
    n = len(day.planned)
    offered = f"{n} more from your goals to choose from: open the app to pick." if n else ""
    if not items:
        return offered.replace("more ", "", 1) or (
            "Nothing planned for today. Send me something to add."
        )
    lines = [
        f"{i}. {'✓ ' if t.done else ''}{t.title}{f' · {t.time:%H:%M}' if t.time else ''}"
        for i, t in enumerate(items, 1)
    ]
    return (
        "Today:\n"
        + "\n".join(lines)
        + (f"\n\n{offered}" if offered else "")
        + "\n\nSend /done 2 to tick item 2."
    )


@command("done", "/done 2 ticks item 2 from /today")
async def done(ctx: BotContext, args: str) -> str:
    if not args.isdigit():
        return "Send /done with the item number from /today, e.g. /done 2"
    items = (await _today_list(ctx)).items
    n = int(args)
    if not 1 <= n <= len(items):
        return f"There's no item {n}. Send /today to see the list."
    todo = items[n - 1]
    await TodoService(ctx.session, ctx.profile.user_id, ctx.today).update(
        todo.id, TodoUpdate(done=True)
    )
    return f"Done: {todo.title}. Nice!"


@command("journal", "/journal a line about today (add mood 4 for the mood)")
async def journal(ctx: BotContext, args: str) -> str:
    day = journal_day(datetime.now(UTC), ZoneInfo(ctx.profile.timezone))
    return await write_journal(ctx.session, ctx.profile, day, args)


@command("help", "this list")
async def help_(ctx: BotContext, args: str) -> str:
    lines = [f"/{name}: {text}" for name, (_, text) in sorted(COMMANDS.items())]
    return 'Send any sentence to quick add it ("Call Rahul 7pm").\n' + "\n".join(lines)
