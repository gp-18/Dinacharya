"""Shared RLS helper for migrations: every user-owned table gets the same policy.

The API connects as the database owner and filters by user_id itself; RLS is
the second line of defence for anything reaching Postgres through Supabase's
own APIs with a user's JWT.
"""

from alembic import op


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
