import datetime as dt
import hmac
import secrets
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from redis.asyncio import Redis
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.cache import invalidate
from app.core.config import get_settings
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.core.redis import get_redis
from app.core.schemas import Schema
from app.profiles.models import ProfileRow
from app.telegram.callbacks import handle_callback
from app.telegram.client import TelegramClient, get_telegram_client
from app.telegram.commands import BotContext, handle_text
from app.telegram.journal import journal_day, reminder_time, write_journal
from app.telegram.models import TelegramLinkCodeRow, TelegramUpdateRow

router = APIRouter(prefix="/api/telegram", tags=["telegram"])

CODE_TTL = dt.timedelta(minutes=15)
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I


class TelegramStatus(Schema):
    configured: bool
    linked: bool
    bot_username: str


class LinkCode(Schema):
    code: str
    expires_at: dt.datetime
    bot_username: str


async def _profile(session: AsyncSession, user: CurrentUser) -> ProfileRow | None:
    return await session.scalar(select(ProfileRow).where(ProfileRow.user_id == user.id))


@router.get("", response_model=TelegramStatus, operation_id="getTelegramStatus")
async def telegram_status(
    user: CurrentUser = Depends(get_current_user), session: AsyncSession = Depends(get_session)
) -> TelegramStatus:
    s = get_settings()
    profile = await _profile(session, user)
    return TelegramStatus(
        configured=bool(s.telegram_bot_token),
        linked=bool(profile and profile.telegram_chat_id),
        bot_username=s.telegram_bot_username,
    )


@router.post(
    "/link-code", response_model=LinkCode, operation_id="createTelegramLinkCode", dependencies=WRITE
)
async def create_link_code(
    user: CurrentUser = Depends(get_current_user), session: AsyncSession = Depends(get_session)
) -> LinkCode:
    """A code to send the bot (/start CODE). It works once, for 15 minutes."""
    await session.execute(delete(TelegramLinkCodeRow).where(TelegramLinkCodeRow.user_id == user.id))
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
    expires = dt.datetime.now(dt.UTC) + CODE_TTL
    session.add(TelegramLinkCodeRow(user_id=user.id, code=code, expires_at=expires))
    await session.flush()
    return LinkCode(
        code=code, expires_at=expires, bot_username=get_settings().telegram_bot_username
    )


@router.delete(
    "/link",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="unlinkTelegram",
    dependencies=WRITE,
)
async def unlink(
    user: CurrentUser = Depends(get_current_user), session: AsyncSession = Depends(get_session)
) -> Response:
    await session.execute(
        update(ProfileRow).where(ProfileRow.user_id == user.id).values(telegram_chat_id=None)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/webhook", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
async def webhook(
    update_body: dict[str, Any],
    secret: str | None = Header(default=None, alias="X-Telegram-Bot-Api-Secret-Token"),
    session: AsyncSession = Depends(get_session),
    bot: TelegramClient = Depends(get_telegram_client),
    redis: Redis | None = Depends(get_redis),
) -> Response:
    """Telegram calls this for every message and button tap. Checked by the secret token header."""
    expected = get_settings().telegram_webhook_secret
    if not expected or not hmac.compare_digest(secret or "", expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Bad secret token")

    done = Response(status_code=status.HTTP_204_NO_CONTENT)
    update_id = update_body.get("update_id")
    if not isinstance(update_id, int):
        return done
    first = await session.scalar(
        insert(TelegramUpdateRow)
        .values(update_id=update_id)
        .on_conflict_do_nothing()
        .returning(TelegramUpdateRow.update_id)
    )
    if first is None:
        return done  # a retry of an update already handled

    query = update_body.get("callback_query")
    if isinstance(query, dict):
        await _button(session, bot, redis, query)
        return done

    message = update_body.get("message") or {}
    chat_id = (message.get("chat") or {}).get("id")
    text = message.get("text")
    if not isinstance(chat_id, int) or not isinstance(text, str):
        return done

    reply = await _reply(session, chat_id, text, reminder_time(message))
    await bot.send(chat_id, reply)
    return done


async def _button(
    session: AsyncSession, bot: TelegramClient, redis: Redis | None, query: dict[str, Any]
) -> None:
    """A tap on a reminder's button: Done, Snooze 10 min or Tomorrow."""
    message = query.get("message") or {}
    chat_id = (message.get("chat") or {}).get("id")
    query_id, data = query.get("id"), query.get("data")
    if not isinstance(query_id, str) or not isinstance(chat_id, int) or not isinstance(data, str):
        return
    profile = await session.scalar(select(ProfileRow).where(ProfileRow.telegram_chat_id == chat_id))
    if profile is None:
        await bot.answer(query_id, "This chat isn't linked to Dinacharya any more.")
        return
    reply, finished = await handle_callback(session, profile, data, str(message.get("text") or ""))
    await bot.answer(query_id, reply)
    if finished:
        await session.flush()
        await invalidate(redis, profile.user_id)
    if finished and isinstance(message.get("message_id"), int):
        await bot.clear_buttons(chat_id, message["message_id"])


async def _reply(
    session: AsyncSession, chat_id: int, text: str, journal_at: dt.datetime | None = None
) -> str:
    if text.startswith(("/start", "/link")):
        code = text.partition(" ")[2].strip().upper()
        if code:
            return await _link(session, chat_id, code)
    profile = await session.scalar(select(ProfileRow).where(ProfileRow.telegram_chat_id == chat_id))
    if profile is None:
        return (
            "Hi! To link this chat, open Dinacharya → Settings → Telegram "
            "and send me /start with the code shown there."
        )
    tz = ZoneInfo(profile.timezone)
    if journal_at is not None and not text.startswith("/"):  # a reply to tonight's journal
        return await write_journal(session, profile, journal_day(journal_at, tz), text)
    today = dt.datetime.now(tz).date()
    return await handle_text(BotContext(session, profile, today), text)


async def _link(session: AsyncSession, chat_id: int, code: str) -> str:
    row = await session.scalar(
        select(TelegramLinkCodeRow).where(
            TelegramLinkCodeRow.code == code,
            TelegramLinkCodeRow.expires_at > dt.datetime.now(dt.UTC),
        )
    )
    if row is None:
        return "That code has expired or was already used. Make a new one in Settings."
    # One chat per account and one account per chat.
    await session.execute(
        update(ProfileRow)
        .where(ProfileRow.telegram_chat_id == chat_id)
        .values(telegram_chat_id=None)
    )
    await session.execute(
        update(ProfileRow).where(ProfileRow.user_id == row.user_id).values(telegram_chat_id=chat_id)
    )
    await session.delete(row)
    return "Linked! Send me anything to add it, /today for today's plan, /help for more."
