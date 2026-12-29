"""How far along a goal is. Pure function; the service gathers the counts."""

from dataclasses import dataclass
from decimal import Decimal

from app.goals.schemas import Progress


@dataclass(frozen=True, slots=True)
class Counts:
    logged: Decimal = Decimal(0)
    steps_done: int = 0
    steps_total: int = 0
    todos_done: int = 0
    todos_total: int = 0
    # A monthly goal's finished and expected weekly goals, and the amount they add.
    weeks_done: int = 0
    weeks_total: int = 0
    weeks_empty: int = 0
    from_weeks: Decimal = Decimal(0)


def compute_progress(
    *,
    mode: str,
    status: str,
    manual_progress: int,
    target_value: Decimal | None,
    counts: Counts,
) -> Progress:
    """
    - target: logged amount out of the target (e.g. 34 of 60 problems)
    - tasks: finished steps out of all steps, or finished to-dos if the goal has no steps
    - manual: the percentage the user set
    A monthly goal also counts the weekly goals that feed it (see rollup.py): each is
    one more part of a tasks goal, or adds its amount to a target.
    A goal marked done is always 100%.
    """
    done: Decimal
    total: Decimal | None
    if mode == "target" and target_value:
        done, total = counts.logged + counts.from_weeks, target_value
    elif mode == "tasks":
        if counts.steps_total:
            done, total = Decimal(counts.steps_done), Decimal(counts.steps_total)
        else:
            done, total = Decimal(counts.todos_done), Decimal(counts.todos_total)
        done, total = done + counts.weeks_done, total + counts.weeks_total
    else:
        done, total = Decimal(manual_progress), None

    if status == "done":
        percent = 100
    elif total is None:
        percent = manual_progress
    elif total <= 0:
        percent = 0
    else:
        percent = int(min(Decimal(100), max(Decimal(0), done * 100 / total)))
    return Progress(
        done=done,
        total=total,
        percent=percent,
        weeks_done=counts.weeks_done,
        weeks_total=counts.weeks_total,
        weeks_empty=counts.weeks_empty,
        from_weeks=counts.from_weeks,
    )
