"""Builds the planned-vs-achieved report for a day, week or month (SPEC 3.5)."""

from collections import defaultdict
from datetime import date, datetime

from sqlalchemy import select

import app.progress.sources  # noqa: F401  (registers the built-in sources)
from app.blocks.models import TimeBlockRow
from app.core.times import minutes_of
from app.pomodoro.models import PomodoroSessionRow
from app.pomodoro.router import day_bounds
from app.progress.maths import (
    achievement,
    day_hours,
    hour_label,
    month_buckets,
    overlap_minutes,
    percent,
    week_buckets,
    window,
)
from app.progress.registry import AREAS, COMMITMENTS, STATS, Window
from app.progress.schemas import AreaRow, Bar, Period, ProgressReport


async def build_report(w: Window, period: Period, now: datetime) -> ProgressReport:
    blocks = list(
        await w.session.scalars(
            select(TimeBlockRow).where(
                TimeBlockRow.user_id == w.user_id,
                TimeBlockRow.kind == "focus",
                TimeBlockRow.date.between(w.start, w.end),
            )
        )
    )
    lo, hi = day_bounds(w.start, w.end, w.tz)
    sessions = list(
        await w.session.scalars(
            select(PomodoroSessionRow).where(
                PomodoroSessionRow.user_id == w.user_id,
                PomodoroSessionRow.kind == "focus",
                PomodoroSessionRow.started_at >= lo,
                PomodoroSessionRow.started_at < hi,
            )
        )
    )
    bars = (
        _day_bars(w, blocks, sessions, now)
        if period == "day"
        else _date_bars(w, period, blocks, sessions)
    )
    focus_done = sum(b.achieved_minutes for b in bars)
    focus_planned = sum(b.planned_minutes for b in bars)

    areas: list[AreaRow] = []
    if focus_done or focus_planned:
        areas.append(
            AreaRow(
                key="focus",
                label="Focus time",
                unit="min",
                done=focus_done,
                planned=focus_planned,
                percent=percent(focus_done, focus_planned),
            )
        )
    for source in AREAS:
        areas.extend(await source(w))
    todos = next((a for a in areas if a.key == "todos"), None)
    stats = [s for source in STATS for s in await source(w)]
    commitments = [c for source in COMMITMENTS for c in await source(w)]
    return ProgressReport(
        period=period,
        start=w.start,
        end=w.end,
        achievement=achievement([(a.done, a.planned) for a in areas if not a.lower_is_better]),
        focus_done_minutes=focus_done,
        focus_planned_minutes=focus_planned,
        todos_done=int(todos.done) if todos else 0,
        todos_total=int(todos.planned) if todos else 0,
        stats=stats,
        bars=bars,
        areas=areas,
        commitments=commitments,
    )


def _date_bars(
    w: Window, period: Period, blocks: list[TimeBlockRow], sessions: list[PomodoroSessionRow]
) -> list[Bar]:
    planned: dict[date, int] = defaultdict(int)
    for b in blocks:
        planned[b.date] += minutes_of(b.end_time) - minutes_of(b.start_time)
    achieved: dict[date, int] = defaultdict(int)
    for s in sessions:
        achieved[s.started_at.astimezone(w.tz).date()] += s.minutes
    buckets = week_buckets(w.start) if period == "week" else month_buckets(w.start)
    bars = []
    for label, first, last in buckets:
        p = sum(v for d, v in planned.items() if first <= d <= last)
        a = sum(v for d, v in achieved.items() if first <= d <= last)
        future = first > w.today
        bars.append(
            Bar(
                label=label,
                start=first,
                planned_minutes=p,
                achieved_minutes=0 if future else a,
                percent=None if future else percent(a, p),
                future=future,
            )
        )
    return bars


def _day_bars(
    w: Window, blocks: list[TimeBlockRow], sessions: list[PomodoroSessionRow], now: datetime
) -> list[Bar]:
    spans = [(minutes_of(b.start_time), minutes_of(b.end_time)) for b in blocks]
    done_spans = []
    for s in sessions:
        start = s.started_at.astimezone(w.tz)
        a = start.hour * 60 + start.minute
        done_spans.append((a, min(24 * 60, a + s.minutes)))
    edges = [m for span in spans + done_spans for m in span]
    local_now = now.astimezone(w.tz)
    bars = []
    for hour in day_hours(edges):
        h0, h1 = hour * 60, hour * 60 + 60
        p = sum(overlap_minutes(a, b, h0, h1) for a, b in spans)
        a = sum(overlap_minutes(x, y, h0, h1) for x, y in done_spans)
        future = w.start > local_now.date() or (
            w.start == local_now.date() and hour > local_now.hour
        )
        bars.append(
            Bar(
                label=hour_label(hour),
                start=w.start,
                planned_minutes=p,
                achieved_minutes=0 if future else a,
                percent=None if future else percent(a, p),
                future=future,
            )
        )
    return bars


def report_window(period: Period, anchor: date) -> tuple[date, date]:
    return window(period, anchor)
