import datetime as dt

from pydantic import Field

from app.core.schemas import Schema


class GoogleStatus(Schema):
    configured: bool = Field(description="False until GOOGLE_CLIENT_ID and _SECRET are set")
    connected: bool
    account: str = Field(description="The name of the connected calendar, usually the address")
    synced_at: dt.datetime | None
    signed_out: bool = Field(description="Google ended the sign-in: connect again")
    problem: str | None
    notice: str | None = Field(description="The last change one side didn't accept")


class GoogleConnect(Schema):
    redirect_uri: str = Field(max_length=300, description="This site's /settings/google page")


class GoogleConsent(Schema):
    url: str = Field(description="Google's sign-in page, to open in this tab")


class GoogleCallback(Schema):
    code: str = Field(min_length=1, max_length=2000)
    state: str = Field(min_length=1, max_length=2000)
