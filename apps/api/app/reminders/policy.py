"""Which reminders go out, and when (Settings → What to send).

- Each source belongs to a kind the user can switch off.
- Quiet hours (bedtime to wake-up): only timed to-dos, events, time blocks, bills and IPO
  dates go out;
  the rest wait until wake-up.
- While a focus session runs, every reminder waits until it ends (a break doesn't hold).
Held reminders are parked as snoozes, so they keep their Done and Snooze buttons.
"""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.profiles.models import ProfileRow
from app.profiles.schemas import NotifySettings, Targets
from app.reminders.registry import Due

KIND = {
    "todo": "todos",
    "habit": "habits",
    "streak": "habits",
    "routine": "habits",
    "plan": "planning",
    "block": "planning",
    "midday": "planning",
    "weekplan": "planning",
    "water": "health",
    "bedtime": "evening",
    "journal": "evening",
    "bill": "money",
    "month": "money",
    "limit": "money",
    "savings": "money",
    "ipo": "money",
    "event": "events",
    "digest": "brief",
    "year": "brief",
    "manifest": "manifest",
}
# Things with a time the user chose, or money deadlines: these come even in quiet hours.
EXACT = frozenset({"todo", "event", "block", "bill", "ipo"})


def notify_of(profile: ProfileRow) -> NotifySettings:
    return NotifySettings.model_validate(profile.notify or {})


def wanted(notify: NotifySettings, due: Due) -> bool:
    kind = KIND.get(due.ref[0])
    return kind is None or bool(getattr(notify, kind))


def quiet_until(targets: Targets, local: datetime) -> datetime | None:
    """Wake-up time, when `local` falls between bedtime and wake-up; else None."""
    bed, wake, now = targets.bedtime, targets.wake_time, local.time()
    if bed == wake:
        return None
    quiet = (now >= bed or now < wake) if bed > wake else (bed <= now < wake)
    if not quiet:
        return None
    day: date = local.date() if now < wake else local.date() + timedelta(days=1)
    return datetime.combine(day, wake, local.tzinfo)


def hold_until(
    notify: NotifySettings,
    profile: ProfileRow,
    due: Due,
    now: datetime,
    focus_ends: datetime | None,
) -> datetime | None:
    """When to send `due` instead of now; None sends it now."""
    if notify.hold_in_focus and focus_ends is not None and focus_ends > now:
        return focus_ends
    if notify.quiet_hours and due.ref[0] not in EXACT:
        targets = Targets.model_validate(profile.targets or {})
        return quiet_until(targets, now.astimezone(ZoneInfo(profile.timezone)))
    return None


def clock(t: time) -> str:
    return f"{t.hour % 12 or 12}:{t.minute:02d} {'am' if t.hour < 12 else 'pm'}"
