"""Sending Telegram messages through the Bot API (httpx)."""

import logging
from typing import Protocol

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class TelegramClient(Protocol):
    async def send(self, chat_id: int, text: str) -> bool: ...


class BotApi:
    def __init__(self, token: str) -> None:
        self.url = f"https://api.telegram.org/bot{token}/sendMessage"

    async def send(self, chat_id: int, text: str) -> bool:
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.post(
                    self.url,
                    json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
                )
            return response.is_success
        except httpx.HTTPError:
            logger.warning("Telegram send failed", exc_info=True)
            return False


class Disabled:
    async def send(self, chat_id: int, text: str) -> bool:
        return False


def get_telegram_client() -> TelegramClient:
    token = get_settings().telegram_bot_token
    return BotApi(token) if token else Disabled()
