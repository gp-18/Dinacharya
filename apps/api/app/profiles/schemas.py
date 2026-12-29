"""Profile schemas. These defaults are the single source of truth for a new profile."""

from datetime import date, datetime, time
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import ConfigDict, Field, field_validator

from app.core.schemas import Schema

Theme = Literal["light", "dark", "system"]


class Targets(Schema):
    water: int = Field(default=8, ge=0, le=40, description="Glasses per day")
    steps: int = Field(default=8000, ge=0, le=100_000)
    sleep_hours: float = Field(default=7.5, ge=0, le=14)
    pages_per_day: int = Field(default=20, ge=0, le=1000)
    dsa_per_day: int = Field(default=2, ge=0, le=50)
    hld_minutes: int = Field(default=60, ge=0, le=600)
    wake_time: time = Field(default=time(7, 0), description="Good morning starts here")
    bedtime: time = Field(
        default=time(23, 0),
        description="A reminder goes 30 minutes before; Good night from 15 minutes before",
    )


class PomodoroSettings(Schema):
    focus_minutes: int = Field(default=25, ge=5, le=180)
    short_break_minutes: int = Field(default=5, ge=1, le=60)
    long_break_minutes: int = Field(default=15, ge=1, le=120)
    sessions_before_long_break: int = Field(default=4, ge=1, le=12)


class NotifySettings(Schema):
    """Which reminders to send (Settings → What to send), quiet hours and focus hold."""

    todos: bool = Field(default=True, description="Timed to-dos, 10 minutes before")
    habits: bool = Field(default=True, description="Habit reminders and streak at risk")
    planning: bool = Field(
        default=True,
        description="Plan my day, focus blocks, the midday top-three check, Sunday planning",
    )
    health: bool = Field(default=True, description="Water")
    evening: bool = Field(default=True, description="Bedtime / Close the day, tonight's journal")
    money: bool = Field(default=True, description="Bills, savings, month in money, IPO dates")
    events: bool = Field(default=True, description="Birthdays, anniversaries and other events")
    brief: bool = Field(default=True, description="The morning brief and the year in review")
    manifest: bool = Field(default=True, description="3-6-9: morning, 2 pm and 7 pm")
    backup: bool = Field(
        default=True, description="Every Sunday at 9 pm, all your data as a file on Telegram"
    )
    quiet_hours: bool = Field(
        default=True,
        description="From bedtime to wake-up, hold all but timed to-dos, events, time blocks, "
        "bills and IPO dates until the morning",
    )
    hold_in_focus: bool = Field(
        default=True, description="While a focus session runs, hold reminders until it ends"
    )


class ProfileSettings(Schema):
    """Everything the user can edit on the Settings page (PUT replaces it whole)."""

    display_name: str = Field(default="", max_length=80)
    city: str = Field(default="Ahmedabad", max_length=80)
    lat: float = Field(default=23.0225, ge=-90, le=90)
    lng: float = Field(default=72.5714, ge=-180, le=180)
    timezone: str = "Asia/Kolkata"
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    week_start: Literal[1, 7] = Field(default=1, description="ISO weekday: 1 = Monday, 7 = Sunday")
    targets: Targets = Field(default_factory=Targets)
    pomodoro: PomodoroSettings = Field(default_factory=PomodoroSettings)
    notify: NotifySettings = Field(default_factory=NotifySettings)
    digest_time: time = Field(
        default=time(7, 0), description="Unused: the morning brief follows targets.wake_time"
    )
    apply_target_date: date = date(2027, 3, 1)
    focus_capacity_ratio: float = Field(default=0.7, ge=0.1, le=1.0)
    best_hours_on: bool = False
    theme: Theme = "system"

    @field_validator("display_name", "city")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"Unknown time zone: {value}") from exc
        return value


class Profile(ProfileSettings):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime


class LocationUpdate(Schema):
    """Where the device is now; the API names the nearest city itself."""

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    timezone: str | None = Field(default=None, description="The device's IANA time zone")

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, value: str | None) -> str | None:
        return None if value is None else ProfileSettings._valid_timezone(value)
