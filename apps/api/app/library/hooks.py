"""Reading on Progress: pages read against pages_per_day (SPEC 3.5)."""

from sqlalchemy import func, select

from app.library.models import ReadingLogRow
from app.profiles.models import ProfileRow
from app.profiles.schemas import Targets
from app.progress.maths import percent
from app.progress.registry import Window, area_source
from app.progress.schemas import AreaRow


@area_source
async def reading_area(w: Window) -> list[AreaRow]:
    pages = await w.session.scalar(
        select(func.coalesce(func.sum(ReadingLogRow.pages), 0)).where(
            ReadingLogRow.user_id == w.user_id,
            ReadingLogRow.log_date >= w.start,
            ReadingLogRow.log_date <= w.end,
        )
    )
    targets_json = await w.session.scalar(
        select(ProfileRow.targets).where(ProfileRow.user_id == w.user_id)
    )
    per_day = Targets.model_validate(targets_json or {}).pages_per_day
    planned = per_day * ((w.end - w.start).days + 1)
    done = max(0, int(pages or 0))
    if not done and not planned:
        return []
    return [
        AreaRow(
            key="reading",
            label="Reading",
            unit="p",
            done=done,
            planned=planned,
            percent=percent(done, planned),
        )
    ]
