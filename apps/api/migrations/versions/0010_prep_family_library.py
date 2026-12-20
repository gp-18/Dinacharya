"""interview prep, family, library

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

from migrations.rls import owned_table

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLORS = "('violet', 'blue', 'green', 'amber', 'coral', 'sky')"


def upgrade() -> None:
    # ---------- prep ----------
    owned_table(
        "prep_items",
        sa.Column("track", sa.String(4), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("pattern", sa.String(60), nullable=False, server_default=""),
        sa.Column("url", sa.String(500)),
        sa.Column("difficulty", sa.String(6)),
        sa.Column("status", sa.String(5), nullable=False, server_default="todo"),
        sa.Column("solved_on", sa.Date()),
        sa.Column("minutes", sa.SmallInteger()),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("note_page_id", sa.Uuid(), sa.ForeignKey("pages.id", ondelete="SET NULL")),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint("track in ('dsa', 'hld', 'core', 'lld', 'oop')", name="prep_track"),
        sa.CheckConstraint("status in ('todo', 'doing', 'done')", name="prep_status"),
        sa.CheckConstraint(
            "difficulty is null or difficulty in ('easy', 'medium', 'hard')", name="prep_difficulty"
        ),
    )
    op.create_index("prep_items_user_track", "prep_items", ["user_id", "track", "sort_order"])
    owned_table(
        "prep_reviews",
        sa.Column(
            "item_id",
            sa.Uuid(),
            sa.ForeignKey("prep_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("round", sa.SmallInteger(), nullable=False, server_default="1"),
        sa.Column("result", sa.String(4)),
        sa.Column("done_on", sa.Date()),
        sa.CheckConstraint("round between 1 and 4", name="prep_review_round"),
        sa.CheckConstraint(
            "result is null or result in ('easy', 'hard')", name="prep_review_result"
        ),
    )
    op.create_index("prep_reviews_user_due", "prep_reviews", ["user_id", "due_on"])
    op.create_index("prep_reviews_item", "prep_reviews", ["item_id"])
    owned_table(
        "mock_interviews",
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(80), nullable=False),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.CheckConstraint("score between 1 and 5", name="mock_score"),
    )
    op.create_index("mock_interviews_user_date", "mock_interviews", ["user_id", "date"])

    # ---------- family ----------
    op.add_column("people", sa.Column("relation", sa.String(40), nullable=False, server_default=""))
    op.add_column(
        "people", sa.Column("household", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column(
        "people", sa.Column("color", sa.String(10), nullable=False, server_default="violet")
    )
    op.add_column("people", sa.Column("keep_every_days", sa.SmallInteger()))
    op.add_column("people", sa.Column("last_contact_on", sa.Date()))
    op.add_column(
        "people", sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0")
    )
    op.create_check_constraint(
        "person_keep_every",
        "people",
        "keep_every_days is null or keep_every_days between 1 and 365",
    )
    owned_table(
        "chores",
        sa.Column("title", sa.String(80), nullable=False),
        sa.Column("member_ids", ARRAY(sa.Uuid()), nullable=False, server_default="{}"),
        sa.Column("every", sa.String(4), nullable=False, server_default="week"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("done_for", sa.Date()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.CheckConstraint("every in ('day', 'week')", name="chore_every"),
    )
    op.create_index("chores_user", "chores", ["user_id"])
    owned_table(
        "lists",
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.create_index("lists_user", "lists", ["user_id"])
    owned_table(
        "list_items",
        sa.Column(
            "list_id", sa.Uuid(), sa.ForeignKey("lists.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("text", sa.String(120), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.create_index("list_items_list", "list_items", ["list_id"])
    owned_table(
        "plants",
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("every_days", sa.SmallInteger(), nullable=False, server_default="3"),
        sa.Column("last_watered_on", sa.Date()),
        sa.Column("person_id", sa.Uuid(), sa.ForeignKey("people.id", ondelete="SET NULL")),
        sa.CheckConstraint("every_days between 1 and 60", name="plant_every"),
    )
    op.create_index("plants_user", "plants", ["user_id"])

    # ---------- library ----------
    owned_table(
        "books",
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("author", sa.String(120), nullable=False, server_default=""),
        sa.Column("total_pages", sa.SmallInteger(), nullable=False),
        sa.Column("current_page", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("chapter", sa.String(120), nullable=False, server_default=""),
        sa.Column("status", sa.String(7), nullable=False, server_default="next"),
        sa.Column("color", sa.String(10), nullable=False, server_default="violet"),
        sa.Column("started_on", sa.Date()),
        sa.Column("finished_on", sa.Date()),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.CheckConstraint("status in ('reading', 'next', 'done')", name="book_status"),
        sa.CheckConstraint(f"color in {COLORS}", name="book_color"),
        sa.CheckConstraint(
            "total_pages > 0 and current_page between 0 and total_pages", name="book_pages"
        ),
    )
    op.create_index("books_user", "books", ["user_id", "status", "sort_order"])
    owned_table(
        "reading_logs",
        sa.Column(
            "book_id", sa.Uuid(), sa.ForeignKey("books.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("pages", sa.SmallInteger(), nullable=False),
        sa.UniqueConstraint("book_id", "log_date", name="reading_log_once"),
    )
    op.create_index("reading_logs_user_date", "reading_logs", ["user_id", "log_date"])
    owned_table(
        "learning_topics",
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("color", sa.String(10), nullable=False, server_default="blue"),
        sa.UniqueConstraint("user_id", "name", name="learning_topic_once"),
    )
    owned_table(
        "learning_logs",
        sa.Column(
            "topic_id",
            sa.Uuid(),
            sa.ForeignKey("learning_topics.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("minutes", sa.SmallInteger(), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.CheckConstraint("minutes between 1 and 600", name="learning_minutes"),
    )
    op.create_index("learning_logs_user_date", "learning_logs", ["user_id", "log_date"])


def downgrade() -> None:
    for table in (
        "learning_logs",
        "learning_topics",
        "reading_logs",
        "books",
        "plants",
        "list_items",
        "lists",
        "chores",
        "mock_interviews",
        "prep_reviews",
        "prep_items",
    ):
        op.drop_table(table)
    op.drop_constraint("person_keep_every", "people")
    for column in (
        "sort_order",
        "last_contact_on",
        "keep_every_days",
        "color",
        "household",
        "relation",
    ):
        op.drop_column("people", column)
