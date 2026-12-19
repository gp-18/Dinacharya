"""notes: pages, page versions, page links

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR

from migrations.rls import owned_table

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EMPTY_DOC = '{"type": "doc", "content": [{"type": "paragraph"}]}'


def upgrade() -> None:
    owned_table(
        "pages",
        sa.Column("parent_id", sa.Uuid(), sa.ForeignKey("pages.id", ondelete="CASCADE")),
        sa.Column("title", sa.String(200), nullable=False, server_default=""),
        sa.Column("icon", sa.String(16)),
        sa.Column("content", JSONB(), nullable=False, server_default=EMPTY_DOC),
        sa.Column("text", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "search",
            TSVECTOR(),
            sa.Computed(
                "to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(text, ''))",
                persisted=True,
            ),
        ),
        sa.Column("tags", ARRAY(sa.String(40)), nullable=False, server_default="{}"),
        sa.Column("favourite", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("trashed_at", sa.DateTime(timezone=True)),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default="0"),
    )
    op.create_index("pages_tree", "pages", ["user_id", "parent_id", "sort_order"])
    op.create_index("pages_search", "pages", ["search"], postgresql_using="gin")

    owned_table(
        "page_versions",
        sa.Column(
            "page_id", sa.Uuid(), sa.ForeignKey("pages.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("title", sa.String(200), nullable=False, server_default=""),
        sa.Column("content", JSONB(), nullable=False),
        sa.Column(
            "saved_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_page_versions_page_id", "page_versions", ["page_id", "saved_at"])

    owned_table(
        "page_links",
        sa.Column(
            "from_page_id", sa.Uuid(), sa.ForeignKey("pages.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("to_type", sa.String(6), nullable=False),
        sa.Column("to_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint("to_type in ('page', 'todo', 'goal', 'person')", name="page_link_type"),
    )
    op.create_index("ix_page_links_from_page_id", "page_links", ["from_page_id"])
    op.create_index("ix_page_links_to_id", "page_links", ["user_id", "to_type", "to_id"])


def downgrade() -> None:
    op.drop_table("page_links")
    op.drop_table("page_versions")
    op.drop_table("pages")
