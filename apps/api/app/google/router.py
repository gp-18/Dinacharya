from contextlib import suppress
from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.db import get_session
from app.core.errors import invalid
from app.core.rate_limit import WRITE
from app.google import oauth
from app.google.client import SCOPE, GoogleApi, GoogleError, get_google
from app.google.models import GoogleEventRow, GoogleLinkRow
from app.google.schemas import GoogleCallback, GoogleConnect, GoogleConsent, GoogleStatus
from app.google.sync import API_OFF, sync
from app.profiles.deps import get_profile
from app.profiles.schemas import Profile
from app.today.attention import attention_source
from app.today.schemas import AttentionItem

router = APIRouter(prefix="/api/google", tags=["google"])


def _configured(google: GoogleApi | None = Depends(get_google)) -> GoogleApi:
    if google is None:
        raise invalid("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the API first")
    return google


async def _link(session: AsyncSession, user_id: UUID) -> GoogleLinkRow | None:
    return await session.scalar(
        select(GoogleLinkRow)
        .where(GoogleLinkRow.user_id == user_id)
        .execution_options(populate_existing=True)
    )


async def _status(session: AsyncSession, user_id: UUID, google: GoogleApi | None) -> GoogleStatus:
    link = await _link(session, user_id)
    return GoogleStatus(
        configured=google is not None,
        connected=link is not None,
        account=link.account if link else "",
        synced_at=link.synced_at if link else None,
        signed_out=bool(link and link.signed_out),
        problem=link.problem if link else None,
        notice=link.notice if link else None,
    )


@router.get("", response_model=GoogleStatus, operation_id="getGoogleStatus")
async def google_status(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    google: GoogleApi | None = Depends(get_google),
) -> GoogleStatus:
    return await _status(session, user.id, google)


@router.post(
    "/connect", response_model=GoogleConsent, operation_id="connectGoogle", dependencies=WRITE
)
async def connect(
    body: GoogleConnect,
    user: CurrentUser = Depends(get_current_user),
    google: GoogleApi = Depends(_configured),
) -> GoogleConsent:
    """Where to send the browser to sign in with Google and allow the calendar."""
    if not oauth.valid_return(body.redirect_uri):
        raise invalid("That isn't Dinacharya's own page")
    state = oauth.make_state(google, user.id, body.redirect_uri)
    return GoogleConsent(url=google.consent_url(body.redirect_uri, state))


@router.post(
    "/callback", response_model=GoogleStatus, operation_id="finishGoogle", dependencies=WRITE
)
async def callback(
    body: GoogleCallback,
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    google: GoogleApi = Depends(_configured),
    _profile: Profile = Depends(get_profile),  # the sync needs the time zone
) -> GoogleStatus:
    """Finish signing in with the code Google sent back. The first sync comes next."""
    redirect_uri = oauth.read_state(google, user.id, body.state)
    if redirect_uri is None:
        raise invalid("That sign-in took too long or was started elsewhere. Try again.")
    try:
        tokens = await google.exchange(body.code, redirect_uri)
    except GoogleError as exc:
        if exc.reason == "invalid_client":
            raise invalid("Google doesn't know this client id and secret. Check both.") from exc
        raise invalid("Google didn't accept that sign-in. Try connecting again.") from exc
    if SCOPE not in tokens.scopes or not tokens.refresh:
        raise invalid("Allow access to your calendar on Google's page, then try again.")
    try:
        account = str((await google.list(tokens.access, maxResults="1")).get("summary") or "")
    except GoogleError as exc:
        raise invalid(
            API_OFF if exc.setup else "Google Calendar didn't answer. Try again."
        ) from exc

    known = await _link(session, user.id)
    if known is None or known.account != account[:300]:
        # Another calendar: what we know about the old one's events means nothing here.
        await session.execute(delete(GoogleLinkRow).where(GoogleLinkRow.user_id == user.id))
        await session.execute(delete(GoogleEventRow).where(GoogleEventRow.user_id == user.id))
    fresh = {
        "refresh_token": oauth.seal(google, tokens.refresh),
        "account": account[:300],
        "signed_out": False,
        "problem": None,
        "notice": None,
    }
    await session.execute(
        insert(GoogleLinkRow)
        .values(user_id=user.id, **fresh)
        .on_conflict_do_update(index_elements=[GoogleLinkRow.user_id], set_=fresh)
    )
    return await _status(session, user.id, google)


@router.post("/sync", response_model=GoogleStatus, operation_id="syncGoogle", dependencies=WRITE)
async def sync_now(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    google: GoogleApi = Depends(_configured),
) -> GoogleStatus:
    """Both ways, now. It runs by itself every 5 minutes too."""
    await sync(google, user.id)
    return await _status(session, user.id, google)


@router.delete(
    "", status_code=status.HTTP_204_NO_CONTENT, operation_id="disconnectGoogle", dependencies=WRITE
)
async def disconnect(
    user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
    google: GoogleApi | None = Depends(get_google),
) -> Response:
    """Stop syncing. The events stay on both sides."""
    link = await _link(session, user.id)
    if link is not None and google is not None:
        # Already ended on Google's side, or unreachable: forget it here anyway.
        with suppress(GoogleError):
            await google.revoke(oauth.unseal(google, link.refresh_token))
    await session.execute(delete(GoogleEventRow).where(GoogleEventRow.user_id == user.id))
    await session.execute(delete(GoogleLinkRow).where(GoogleLinkRow.user_id == user.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@attention_source
async def signed_out(session: AsyncSession, user_id: UUID, today: date) -> list[AttentionItem]:
    """A sync that has stopped is easy to miss, so Today says so."""
    link = await _link(session, user_id)
    if link is None or not link.signed_out:
        return []
    return [
        AttentionItem(
            title="Google Calendar isn't syncing",
            meta="Connect it again",
            area="Settings",
            href="/settings#google-calendar",
            tone="amber",
        )
    ]
