"""Talking to the Telegram Bot API (httpx): messages with buttons, answers, files."""

import logging
from collections.abc import Sequence
from typing import Any, Protocol

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

Button = tuple[str, str]  # (label, callback data: at most 64 bytes)


class TelegramClient(Protocol):
    async def send(self, chat_id: int, text: str, buttons: Sequence[Button] = ()) -> bool: ...

    async def answer(self, callback_id: str, text: str) -> None: ...

    async def clear_buttons(self, chat_id: int, message_id: int) -> None: ...

    async def send_document(
        self, chat_id: int, filename: str, content: bytes, caption: str
    ) -> bool: ...


class BotApi:
    def __init__(self, token: str) -> None:
        self.base = f"https://api.telegram.org/bot{token}/"

    async def _call(self, method: str, seconds: float = 10, **kwargs: Any) -> bool:
        try:
            async with httpx.AsyncClient(timeout=seconds) as client:
                response = await client.post(self.base + method, **kwargs)
            return response.is_success
        except httpx.HTTPError:
            logger.warning("Telegram %s failed", method, exc_info=True)
            return False

    async def send(self, chat_id: int, text: str, buttons: Sequence[Button] = ()) -> bool:
        body: dict[str, Any] = {"chat_id": chat_id, "text": text, "disable_web_page_preview": True}
        if buttons:
            row = [{"text": label, "callback_data": data} for label, data in buttons]
            body["reply_markup"] = {"inline_keyboard": [row]}
        return await self._call("sendMessage", json=body)

    async def answer(self, callback_id: str, text: str) -> None:
        await self._call(
            "answerCallbackQuery", json={"callback_query_id": callback_id, "text": text}
        )

    async def clear_buttons(self, chat_id: int, message_id: int) -> None:
        await self._call(
            "editMessageReplyMarkup",
            json={
                "chat_id": chat_id,
                "message_id": message_id,
                "reply_markup": {"inline_keyboard": []},
            },
        )

    async def send_document(
        self, chat_id: int, filename: str, content: bytes, caption: str
    ) -> bool:
        return await self._call(
            "sendDocument",
            seconds=60,
            data={"chat_id": str(chat_id), "caption": caption},
            files={"document": (filename, content, "application/json")},
        )


class Disabled:
    async def send(self, chat_id: int, text: str, buttons: Sequence[Button] = ()) -> bool:
        return False

    async def answer(self, callback_id: str, text: str) -> None:
        return None

    async def clear_buttons(self, chat_id: int, message_id: int) -> None:
        return None

    async def send_document(
        self, chat_id: int, filename: str, content: bytes, caption: str
    ) -> bool:
        return False


def get_telegram_client() -> TelegramClient:
    token = get_settings().telegram_bot_token
    return BotApi(token) if token else Disabled()
