"""The areas Progress knows from the start: focus time, to-dos and number goals,
plus the goals you set for the period as commitments."""

from decimal import Decimal

from sqlalchemy import func, select

from app.goals.models import GoalLogRow, GoalRow, GoalTargetRow
from app.goals.periods import period_end
from app.goals.rollup import weekly_feeds
from app.goals.schemas import Goal
from app.goals.service import GoalService
from app.progress.maths import commitment_status, percent
from app.progress.registry import Window, area_source, commitment_source
from app.progress.schemas import AreaRow, Commitment
from app.todos.models import TodoRow


@area_source
async def todos(w: Window) -> list[AreaRow]:
    total, done = (
        await w.session.execute(
            select(func.count(), func.count(TodoRow.done_at)).where(
                TodoRow.user_id == w.user_id,
                TodoRow.date.between(w.start, w.end),
                TodoRow.dismissed_at.is_(None),
            )
        )
    ).one()
    if not total:
        return []
    return [
        AreaRow(
            key="todos",
            label="To-dos",
            unit="to-dos",
            done=done,
            planned=total,
            percent=percent(done, total),
        )
    ]


@area_source
async def number_goals(w: Window) -> list[AreaRow]:
    """Each goal with a number target: its day targets in the window vs what was logged."""
    planned = {
        goal_id: total
        for goal_id, total in await w.session.execute(
            select(GoalTargetRow.goal_id, func.sum(GoalTargetRow.target_value))
            .join(GoalRow, GoalRow.id == GoalTargetRow.goal_id)
            .where(
                GoalTargetRow.user_id == w.user_id,
                GoalTargetRow.level == "day",
                GoalTargetRow.date.between(w.start, w.end),
                GoalRow.status != "dropped",
                GoalRow.progress_mode == "target",
            )
            .group_by(GoalTargetRow.goal_id)
        )
    }
    done = {
        goal_id: total
        for goal_id, total in await w.session.execute(
            select(GoalLogRow.goal_id, func.sum(GoalLogRow.value))
            .where(GoalLogRow.user_id == w.user_id, GoalLogRow.date.between(w.start, w.end))
            .group_by(GoalLogRow.goal_id)
        )
    }
    ids = set(planned) | set(done)
    if not ids:
        return []
    goals = (
        await w.session.scalars(
            select(GoalRow)
            .where(GoalRow.id.in_(ids), GoalRow.progress_mode == "target")
            .order_by(GoalRow.period_start, GoalRow.created_at)
        )
    ).all()
    for goal_id, feed in (await weekly_feeds(w.session, w.user_id, goals)).items():
        added = sum((v for d, v in feed.amounts.items() if w.start <= d <= w.end), Decimal(0))
        done[goal_id] = done.get(goal_id, Decimal(0)) + added
    rows = []
    for g in goals:
        p, d = planned.get(g.id, Decimal(0)), done.get(g.id, Decimal(0))
        rows.append(
            AreaRow(
                key=f"goal:{g.id}",
                label=g.title,
                unit=g.unit,
                done=d,
                planned=p,
                percent=percent(d, p),
            )
        )
    return rows


def _parts(g: Goal) -> str:
    """What a goal without a number counts: "steps", "to-dos", "steps and weekly goals"."""
    weeks = g.progress.weeks_total
    own = "steps" if g.steps else "to-dos" if not weeks or g.progress.total != weeks else ""
    return " and ".join(filter(None, [own, "weekly goals" if weeks else ""]))


@commitment_source
async def period_goals(w: Window) -> list[Commitment]:
    """The goals set for exactly this day, week or month."""
    period = "day" if w.start == w.end else "week" if (w.end - w.start).days == 6 else "month"
    goals = [
        g
        for g in await GoalService(w.session, w.user_id, w.today).in_range(w.start, w.end)
        if g.period == period and g.period_start == w.start and g.status != "dropped"
    ]
    out = []
    for g in goals:
        p = g.progress
        if p.total is not None:
            unit = g.unit if g.progress_mode == "target" else _parts(g)
            meta = f"{p.done:g} of {p.total:g} {unit or ''}".strip()
        else:
            meta = f"{p.percent}%"
        out.append(
            Commitment(
                title=g.title,
                level=period,
                status=commitment_status(
                    finished=g.status == "done",
                    pct=p.percent,
                    start=g.period_start,
                    end=period_end(g.period, g.period_start),
                    today=w.today,
                ),
                meta=meta,
                href="/plans",
            )
        )
    return out
