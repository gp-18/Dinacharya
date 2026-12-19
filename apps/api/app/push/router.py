from fastapi import APIRouter, Depends, Response, status
from pydantic import Field
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.config import get_settings
from app.core.crud import Owned
from app.core.db import get_session
from app.core.rate_limit import WRITE
from app.core.schemas import Schema
from app.push.models import PushSubscriptionRow
from app.push.sender import Message, PushSender, get_push_sender

router = APIRouter(prefix="/api/push", tags=["push"])


class Keys(Schema):
    p256dh: str = Field(min_length=1, max_length=200)
    auth: str = Field(min_length=1, max_length=100)


class Subscription(Schema):
    """The browser's PushSubscription.toJSON()."""

    endpoint: str = Field(min_length=10, max_length=2000, pattern=r"^https://")
    keys: Keys
    user_agent: str = Field(default="", max_length=300)


class Unsubscribe(Schema):
    endpoint: str = Field(max_length=2000)


class PushStatus(Schema):
    configured: bool
    public_key: str = Field(description="VAPID public key for PushManager.subscribe")
    devices: int


@router.get("", response_model=PushStatus, operation_id="getPushStatus")
async def push_status(
    user: CurrentUser = Depends(get_current_user), session: AsyncSession = Depends(get_session)
) -> PushStatus:
    devices = await Owned(session, user.id, PushSubscriptionRow, "Device").all()
    s = get_settings()
    return PushStatus(
        configured=bool(s.vapid_private_key), public_key=s.vapid_public_key, devices=len(devices)
    )


@router.post(
    "/subscriptions",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="subscribePush",
    dependencies=WRITE,
)
async def subscribe(
    body: Subscription,
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> Response:
    """Save this device. The same endpoint signing in as someone else moves to them."""
    values = {
        "user_id": user.id,
        "endpoint": body.endpoint,
        "p256dh": body.keys.p256dh,
        "auth": body.keys.auth,
        "user_agent": body.user_agent,
    }
    stmt = insert(PushSubscriptionRow).values(values)
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["endpoint"], set_={k: stmt.excluded[k] for k in values}
        )
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/unsubscribe",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="unsubscribePush",
    dependencies=WRITE,
)
async def unsubscribe(
    body: Unsubscribe,
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await session.execute(
        delete(PushSubscriptionRow).where(
            PushSubscriptionRow.user_id == user.id, PushSubscriptionRow.endpoint == body.endpoint
        )
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/test", response_model=PushStatus, operation_id="testPush", dependencies=WRITE)
async def test_push(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    send: PushSender = Depends(get_push_sender),
) -> PushStatus:
    """Send a test notification to every device of mine."""
    subs = await Owned(session, user.id, PushSubscriptionRow, "Device").all()
    message = Message(
        title="Dinacharya", body="Notifications work on this device.", url="/today", tag="test"
    )
    alive = 0
    for sub in subs:
        if await send(sub, message):
            alive += 1
        else:
            await session.delete(sub)
    s = get_settings()
    return PushStatus(
        configured=bool(s.vapid_private_key), public_key=s.vapid_public_key, devices=alive
    )
