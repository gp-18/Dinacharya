"""Imports every model so the metadata (Alembic, foreign keys) knows all tables."""

from app.blocks.models import TimeBlockRow
from app.cron.health import CronRunRow
from app.events.models import EventRow
from app.family.models import ChoreRow, ListItemRow, ListRow, PlantRow
from app.gita.models import GitaReadRow
from app.goals.models import GoalLogRow, GoalRow, GoalStepRow, GoalTargetRow
from app.google.models import GoogleEventRow, GoogleLinkRow
from app.habits.models import HabitFreezeRow, HabitLogRow, HabitRow, HabitSkipRow
from app.inbox.models import InboxItemRow
from app.ipos.models import IpoApplicationRow, IpoFeedRow
from app.journal.models import JournalEntryRow
from app.library.models import BookRow, LearningLogRow, LearningTopicRow, ReadingLogRow
from app.manifest.models import ManifestationRow, ManifestDayRow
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
from app.planning.models import DayPlanRow, WeeklyPlanRow
from app.pomodoro.models import FocusAlarmRow, PomodoroSessionRow
from app.prep.models import MockInterviewRow, PrepItemRow, PrepReviewRow
from app.profiles.models import ProfileRow
from app.push.models import PushSubscriptionRow
from app.reminders.models import NotificationLogRow, ReminderSnoozeRow
from app.routines.models import RoutineRow
from app.savings.models import SavingsChallengeRow, SavingsDepositRow
from app.telegram.models import TelegramLinkCodeRow, TelegramUpdateRow
from app.todos.models import TodoRow
from app.trips.models import TripRow
from app.wellbeing.models import DailyLogRow, MealRow, SelfCareItemRow, SelfCareLogRow, WorkoutRow

__all__ = [
    "AccountRow",
    "BillPaymentRow",
    "BillRow",
    "BookRow",
    "BudgetRow",
    "CategoryRow",
    "ChoreRow",
    "CronRunRow",
    "DailyLogRow",
    "DayPlanRow",
    "EventRow",
    "FocusAlarmRow",
    "GitaReadRow",
    "GoalLogRow",
    "GoalRow",
    "GoalStepRow",
    "GoalTargetRow",
    "GoogleEventRow",
    "GoogleLinkRow",
    "HabitFreezeRow",
    "HabitLogRow",
    "HabitRow",
    "HabitSkipRow",
    "InboxItemRow",
    "IpoApplicationRow",
    "IpoFeedRow",
    "JarMoveRow",
    "JarRow",
    "JournalEntryRow",
    "LearningLogRow",
    "LearningTopicRow",
    "ListItemRow",
    "ListRow",
    "ManifestDayRow",
    "ManifestationRow",
    "MealRow",
    "MockInterviewRow",
    "NotificationLogRow",
    "PageLinkRow",
    "PageRow",
    "PageVersionRow",
    "PersonRow",
    "PlantRow",
    "PomodoroSessionRow",
    "PrepItemRow",
    "PrepReviewRow",
    "ProfileRow",
    "PushSubscriptionRow",
    "ReadingLogRow",
    "ReminderSnoozeRow",
    "RoutineRow",
    "RuleRow",
    "SavingsChallengeRow",
    "SavingsDepositRow",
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
    "WeeklyPlanRow",
    "WorkoutRow",
]
