"""Send one due reminder at most once, by push and Telegram (SPEC 9)."""

import hashlib
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.profiles.models import ProfileRow
from app.push.models import PushSubscriptionRow
from app.push.sender import Message, PushSender
from app.reminders.models import NotificationLogRow, ReminderSnoozeRow
from app.reminders.registry import Due
from app.reminders.snooze import DONE_LABELS, sign
from app.telegram.client import Button, TelegramClient
from app.telegram.journal import JOURNAL_HINT


def telegram_buttons(due: Due, log_id: UUID) -> list[Button]:
    """Done / Snooze 10 min / Tomorrow under a Telegram reminder (see app.telegram.callbacks).
    The callback names the notification log row; the chat it comes from proves the user."""
    if not due.snoozable:
        return []
    source = due.ref[0]
    buttons: list[Button] = []
    if source in DONE_LABELS:
        buttons.append((DONE_LABELS[source], f"d:{log_id}"))
    buttons.append(("Snooze 10 min", f"s:{log_id}"))
    if source == "todo":
        buttons.append(("Tomorrow →", f"t:{log_id}"))
    return buttons


def telegram_text(due: Due) -> str:
    text = f"⏰ {due.title}\n{due.body}"
    return f"{text}\n{JOURNAL_HINT}" if due.ref[0] == "journal" else text


class Deliverer:
    def __init__(self, session: AsyncSession, push: PushSender, telegram: TelegramClient) -> None:
        self.session = session
        self.push = push
        self.telegram = telegram

    async def deliver(
        self, profile: ProfileRow, due: Due, hold_until: datetime | None = None
    ) -> bool:
        """False when it was already sent (the log's unique key). With `hold_until` (quiet
        hours, a focus session) it's logged now and parked as a snooze that fires then."""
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
        if hold_until is not None:
            await self._hold(profile, due, log_id, hold_until)
            return True
        channels = []
        if await self._push(profile, due):
            channels.append("push")
        if profile.telegram_chat_id and await self.telegram.send(
            profile.telegram_chat_id, telegram_text(due), telegram_buttons(due, log_id)
        ):
            channels.append("telegram")
        row = await self.session.get(NotificationLogRow, log_id)
        if row is not None:
            row.channels = ",".join(channels)
        return True

    async def _hold(self, profile: ProfileRow, due: Due, log_id: UUID, until: datetime) -> None:
        source, source_id = due.ref
        await self.session.execute(
            insert(ReminderSnoozeRow)
            .values(
                user_id=profile.user_id,
                token_hash=hashlib.sha256(f"hold:{log_id}".encode()).hexdigest(),
                source=source[:20],
                source_id=source_id,
                title=due.title[:200],
                body=due.body[:500],
                url=due.url[:200],
                fire_at=until,
            )
            .on_conflict_do_nothing(index_elements=[ReminderSnoozeRow.token_hash])
        )
        row = await self.session.get(NotificationLogRow, log_id)
        if row is not None:
            row.channels = "held"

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
            done=DONE_LABELS.get(due.ref[0]) if token is not None else None,
        )
        gone = [s.id for s in subs if not await self.push(s, message)]
        if gone:
            await self.session.execute(
                delete(PushSubscriptionRow).where(PushSubscriptionRow.id.in_(gone))
            )
        return len(subs) > len(gone)
