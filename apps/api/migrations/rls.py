"""Shared helpers for migrations: every user-owned table is built the same way.

The API connects as the database owner and filters by user_id itself; RLS is
the second line of defence for anything reaching Postgres through Supabase's
own APIs with a user's JWT.
"""

from typing import Any

import sqlalchemy as sa
from alembic import op


def owned_table(name: str, *columns: Any) -> None:
    """Create a table with id, user_id, created_at, updated_at, RLS and the updated_at trigger."""
    op.create_table(
        name,
        sa.Column("id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("auth.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        *columns,
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    enable_owner_rls(name)
    create_updated_at_trigger(name)


def enable_owner_rls(table: str) -> None:
    op.execute(f"alter table public.{table} enable row level security")
    op.execute(
        f"""
        create policy "{table}_owner" on public.{table}
        for all to authenticated
        using ((select auth.uid()) = user_id)
        with check ((select auth.uid()) = user_id)
        """
    )


def create_updated_at_trigger(table: str) -> None:
    op.execute(
        f"""
        create trigger {table}_updated_at before update on public.{table}
        for each row execute function public.set_updated_at()
        """
    )
