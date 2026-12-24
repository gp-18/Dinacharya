"""Send one due reminder at most once, by push and Telegram (SPEC 9)."""

from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow
from app.push.models import PushSubscriptionRow
from app.push.sender import Message, PushSender
from app.reminders.models import NotificationLogRow
from app.reminders.registry import Due
from app.reminders.snooze import DONE_SOURCES, sign
from app.telegram.client import TelegramClient


class Deliverer:
    def __init__(self, session: AsyncSession, push: PushSender, telegram: TelegramClient) -> None:
        self.session = session
        self.push = push
        self.telegram = telegram

    async def deliver(self, profile: ProfileRow, due: Due) -> bool:
        """False when it was already sent (the log's unique key)."""
        log_id = await self.session.scalar(
            insert(NotificationLogRow)
            .values(
                user_id=profile.user_id,
                source=due.source,
                source_id=due.source_id,
                occurrence=due.occurrence,
                offset_min=due.offset,
            )
            .on_conflict_do_nothing(constraint="notification_once")
            .returning(NotificationLogRow.id)
        )
        if log_id is None:
            return False
        channels = []
        if await self._push(profile, due):
            channels.append("push")
        if profile.telegram_chat_id and await self.telegram.send(
            profile.telegram_chat_id, f"⏰ {due.title}\n{due.body}"
        ):
            channels.append("telegram")
        row = await self.session.get(NotificationLogRow, log_id)
        if row is not None:
            row.channels = ",".join(channels)
        return True

    async def _push(self, profile: ProfileRow, due: Due) -> bool:
        subs = (
            await self.session.scalars(
                select(PushSubscriptionRow).where(PushSubscriptionRow.user_id == profile.user_id)
            )
        ).all()
        if not subs:
            return False
        token = sign(profile.user_id, due, datetime.now(UTC)) if due.snoozable else None
        message = Message(
            title=due.title,
            body=due.body,
            url=due.url,
            tag=due.tag or f"{due.source}:{due.source_id}",
            snooze=token,
            done=token is not None and due.ref[0] in DONE_SOURCES,
        )
        gone = [s.id for s in subs if not await self.push(s, message)]
        if gone:
            await self.session.execute(
                delete(PushSubscriptionRow).where(PushSubscriptionRow.id.in_(gone))
            )
        return len(subs) > len(gone)
