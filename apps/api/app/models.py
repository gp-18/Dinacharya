"""Imports every model so the metadata (Alembic, foreign keys) knows all tables."""

from app.blocks.models import TimeBlockRow
from app.events.models import EventRow
from app.gita.models import GitaReadRow
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.habits.models import HabitFreezeRow, HabitLogRow, HabitRow
from app.inbox.models import InboxItemRow
from app.journal.models import JournalEntryRow
from app.money.models import (
    AccountRow,
    BillPaymentRow,
    BillRow,
    BudgetRow,
    CategoryRow,
    JarMoveRow,
    JarRow,
    RuleRow,
    SplitRow,
    SplitShareRow,
    TransactionRow,
)
from app.notes.models import PageLinkRow, PageRow, PageVersionRow
from app.people.models import PersonRow
from app.pomodoro.models import PomodoroSessionRow
from app.profiles.models import ProfileRow
from app.push.models import PushSubscriptionRow
from app.reminders.models import NotificationLogRow
from app.telegram.models import TelegramLinkCodeRow, TelegramUpdateRow
from app.todos.models import TodoRow
from app.trips.models import TripRow
from app.wellbeing.models import DailyLogRow, MealRow, SelfCareItemRow, SelfCareLogRow, WorkoutRow

__all__ = [
    "AccountRow",
    "BillPaymentRow",
    "BillRow",
    "BudgetRow",
    "CategoryRow",
    "DailyLogRow",
    "EventRow",
    "GitaReadRow",
    "GoalLogRow",
    "GoalRow",
    "GoalStepRow",
    "GoalTargetRow",
    "HabitFreezeRow",
    "HabitLogRow",
    "HabitRow",
    "InboxItemRow",
    "JarMoveRow",
    "JarRow",
    "JournalEntryRow",
    "MealRow",
    "NotificationLogRow",
    "PageLinkRow",
    "PageRow",
    "PageVersionRow",
    "PersonRow",
    "PomodoroSessionRow",
    "ProfileRow",
    "PushSubscriptionRow",
    "RuleRow",
    "SelfCareItemRow",
    "SelfCareLogRow",
    "SplitRow",
    "SplitShareRow",
    "TelegramLinkCodeRow",
    "TelegramUpdateRow",
    "TimeBlockRow",
    "TodoRow",
    "TransactionRow",
    "TripRow",
    "WorkoutRow",
]
