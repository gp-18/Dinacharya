"""Imports every model so the metadata (Alembic, foreign keys) knows all tables."""

from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.inbox.models import InboxItemRow
from app.profiles.models import ProfileRow
from app.todos.models import TodoRow

__all__ = [
    "GoalLogRow",
    "GoalRow",
    "GoalStepRow",
    "GoalTargetRow",
    "InboxItemRow",
    "ProfileRow",
    "TodoRow",
]
