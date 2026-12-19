"""Imports every model so the metadata (Alembic, foreign keys) knows all tables."""

from app.blocks.models import TimeBlockRow
from app.gita.models import GitaReadRow
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.inbox.models import InboxItemRow
from app.pomodoro.models import PomodoroSessionRow
from app.profiles.models import ProfileRow
from app.todos.models import TodoRow
from app.trips.models import TripRow

__all__ = [
    "GitaReadRow",
    "GoalLogRow",
    "GoalRow",
    "GoalStepRow",
    "GoalTargetRow",
    "InboxItemRow",
    "PomodoroSessionRow",
    "ProfileRow",
    "TimeBlockRow",
    "TodoRow",
    "TripRow",
]
