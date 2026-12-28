"""3-6-9 reminders (SPEC 3.18): morning (30 minutes after wake-up), 2 pm and 7 pm, each only
while that session isn't written, and only for someone who did a 3-6-9 in the last two weeks
(no nagging before it's been tried). Manifestations also show in Ctrl+K search."""

from datetime import datetime, time, timedelta

from sqlalchemy import select

from app.manifest.models import ManifestationRow, ManifestDayRow
from app.manifest.schemas import GOALS
from app.manifest.service import written
from app.reminders.brief import wake_time
from app.reminders.registry import Due, Tick, reminder_source
from app.search.registry import PER_KIND, Query, SearchHit, search_source

AFTER_WAKE = timedelta(minutes=30)
AFTERNOON = time(14, 0)
EVENING = time(19, 0)
ACTIVE_WITHIN = timedelta(days=14)
LABELS = {"morning": "Morning", "afternoon": "Afternoon", "evening": "Evening"}


@reminder_source
async def three_six_nine(tick: Tick) -> list[Due]:
    day = tick.hi.astimezone(tick.tz).date()
    times = {
        "morning": datetime.combine(day, wake_time(tick.profile.targets), tick.tz) + AFTER_WAKE,
        "afternoon": datetime.combine(day, AFTERNOON, tick.tz),
        "evening": datetime.combine(day, EVENING, tick.tz),
    }
    due_now = [part for part, at in times.items() if tick.lo < at <= tick.hi]
    if not due_now:
        return []
    rows = {
        r.day: r
        for r in (
            await tick.session.scalars(
                select(ManifestDayRow).where(
                    ManifestDayRow.user_id == tick.user_id,
                    ManifestDayRow.day >= day - ACTIVE_WITHIN,
                    ManifestDayRow.day <= day,
                )
            )
        ).all()
    }
    if not rows:
        return []
    today = rows.get(day)
    line = today.affirmation.strip() if today else ""
    out = []
    for part in due_now:
        goal = GOALS[part]
        if today is not None and written(getattr(today, part)) >= goal:
            continue
        body = (
            f"Write today's line {goal} times: “{line}”"
            if line
            else f"Choose today's line and write it {goal} times."
        )
        out.append(
            Due(
                source="manifest",
                source_id=tick.user_id,
                occurrence=times[part],
                offset=0,
                title=f"3-6-9 · {LABELS[part]}",
                body=body,
                url="/manifest",
            )
        )
    return out


@search_source
async def manifestations(q: Query) -> list[SearchHit]:
    rows = await q.session.execute(
        select(ManifestationRow.id, ManifestationRow.body, ManifestationRow.created_at)
        .where(ManifestationRow.user_id == q.user_id, ManifestationRow.body.ilike(q.like))
        .order_by(ManifestationRow.created_at.desc())
        .limit(PER_KIND)
    )
    return [
        SearchHit(kind="manifest", id=i, title=body[:120], date=created.date())
        for i, body, created in rows
    ]
