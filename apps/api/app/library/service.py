"""Library (SPEC 3.13): books with page progress and a finish estimate, the learning log."""

import math
from collections import defaultdict
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import streaks
from app.core.crud import Owned
from app.core.errors import invalid
from app.habits.service import auto_tick
from app.library.models import BookRow, LearningLogRow, LearningTopicRow, ReadingLogRow
from app.library.schemas import (
    Book,
    BookCreate,
    BookUpdate,
    HeatDay,
    LearningCreate,
    LearningLog,
    LibraryBoard,
    PagesLog,
    TopicStat,
)
from app.profiles.schemas import Targets

MAX_BOOKS = 1000
PACE_DAYS = 14
HEATMAP_DAYS = 84
TOPIC_COLORS = ("blue", "violet", "green", "amber", "coral", "sky")


class LibraryService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, targets: Targets) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.targets = targets
        self.books = Owned(session, user_id, BookRow, "Book")
        self.logs = Owned(session, user_id, LearningLogRow, "Learning log")

    # ---------- reading ----------

    async def _pages_by_day(self, since: date) -> dict[date, int]:
        rows = await self.session.execute(
            select(ReadingLogRow.log_date, func.sum(ReadingLogRow.pages))
            .where(ReadingLogRow.user_id == self.user_id, ReadingLogRow.log_date >= since)
            .group_by(ReadingLogRow.log_date)
        )
        return {d: int(n) for d, n in rows if n and n > 0}

    async def _pace(self) -> float:
        pages = await self._pages_by_day(self.today - timedelta(days=PACE_DAYS - 1))
        return round(sum(pages.values()) / PACE_DAYS, 1)

    def _out(self, row: BookRow, pace: float) -> Book:
        left = max(0, row.total_pages - row.current_page)
        per_day = pace or self.targets.pages_per_day
        finish = (
            self.today + timedelta(days=math.ceil(left / per_day))
            if row.status == "reading" and per_day > 0
            else None
        )
        return Book(
            id=row.id,
            title=row.title,
            author=row.author,
            total_pages=row.total_pages,
            current_page=row.current_page,
            chapter=row.chapter,
            status=row.status,
            color=row.color,
            started_on=row.started_on,
            finished_on=row.finished_on,
            percent=min(100, round(row.current_page * 100 / row.total_pages)),
            finish_on=finish,
        )

    async def board(self) -> LibraryBoard:
        rows = await self.books.all(order_by=(BookRow.sort_order,))
        pace = await self._pace()
        days = await self._pages_by_day(self.today - timedelta(days=800))
        done = sorted(
            (r for r in rows if r.status == "done"),
            key=lambda r: r.finished_on or date.min,
            reverse=True,
        )
        learning, topics, heatmap, learning_streak = await self._learning()
        return LibraryBoard(
            reading=[self._out(r, pace) for r in rows if r.status == "reading"],
            up_next=[self._out(r, pace) for r in rows if r.status == "next"],
            finished=[self._out(r, pace) for r in done[:10]],
            finished_this_year=sum(
                r.finished_on is not None and r.finished_on.year == self.today.year for r in done
            ),
            pages_today=days.get(self.today, 0),
            pages_target=self.targets.pages_per_day,
            pace=pace,
            reading_streak=streaks.current(set(days), self.today),
            learning=learning,
            topics=topics,
            heatmap=heatmap,
            learning_streak=learning_streak,
        )

    async def add_book(self, data: BookCreate) -> Book:
        count = await self.session.scalar(
            select(func.count()).where(BookRow.user_id == self.user_id)
        )
        if (count or 0) >= MAX_BOOKS:
            raise invalid(f"The library holds up to {MAX_BOOKS} books")
        row = await self.books.add(
            **data.model_dump(),
            sort_order=count or 0,
            started_on=self.today if data.status == "reading" else None,
            finished_on=self.today if data.status == "done" else None,
            current_page=data.total_pages if data.status == "done" else 0,
        )
        return self._out(row, await self._pace())

    def _status_dates(self, row: BookRow) -> None:
        if row.status == "reading" and row.started_on is None:
            row.started_on = self.today
        if row.status == "done":
            row.finished_on = row.finished_on or self.today
            row.current_page = row.total_pages
        else:
            row.finished_on = None

    async def update_book(self, book_id: UUID, data: BookUpdate) -> Book:
        def check(row: BookRow) -> None:
            if row.current_page > row.total_pages:
                raise invalid("The current page is past the last page")

        row = await self.books.patch(
            book_id,
            data.model_dump(exclude_unset=True),
            not_null={"title", "author", "total_pages", "current_page", "chapter", "status"},
            check=check,
        )
        self._status_dates(row)
        await self.session.flush()
        return self._out(row, await self._pace())

    async def log_pages(self, book_id: UUID, data: PagesLog) -> Book:
        """Move the bookmark and record the pages; reading ticks the Read habit (SPEC 4)."""
        day = data.date or self.today
        if day > self.today:
            raise invalid("You can't log pages for a future day")
        if data.pages == 0:
            raise invalid("Log at least one page")
        row = await self.books.get(book_id)
        before = row.current_page
        row.current_page = min(row.total_pages, max(0, before + data.pages))
        moved = row.current_page - before
        if moved == 0:
            raise invalid("The bookmark is already at that end of the book")
        stmt = insert(ReadingLogRow).values(
            user_id=self.user_id, book_id=book_id, log_date=day, pages=moved
        )
        await self.session.execute(
            stmt.on_conflict_do_update(
                constraint="reading_log_once", set_={"pages": ReadingLogRow.pages + moved}
            )
        )
        if row.status == "next":
            row.status = "reading"
        if row.current_page >= row.total_pages:
            row.status = "done"
        elif row.status == "done":
            row.status = "reading"
        self._status_dates(row)
        await self.session.flush()
        pages = (await self._pages_by_day(day)).get(day, 0)
        await auto_tick(self.session, self.user_id, "reading", day, done=pages > 0)
        return self._out(row, await self._pace())

    async def order(self, ids: list[UUID]) -> LibraryBoard:
        rows = {r.id: r for r in await self.books.all(BookRow.id.in_(ids))}
        for i, book_id in enumerate(ids):
            if book_id in rows:
                rows[book_id].sort_order = i
        await self.session.flush()
        return await self.board()

    async def delete_book(self, book_id: UUID) -> None:
        await self.books.delete(book_id)

    # ---------- learning ----------

    async def _learning(
        self,
    ) -> tuple[list[LearningLog], list[TopicStat], list[HeatDay], int]:
        since = self.today - timedelta(days=HEATMAP_DAYS - 1)
        rows = (
            await self.session.execute(
                select(LearningLogRow, LearningTopicRow.name, LearningTopicRow.color)
                .join(LearningTopicRow, LearningTopicRow.id == LearningLogRow.topic_id)
                .where(LearningLogRow.user_id == self.user_id)
                .order_by(LearningLogRow.log_date.desc(), LearningLogRow.created_at.desc())
                .limit(2000)
            )
        ).all()
        per_day: dict[date, int] = defaultdict(int)
        per_topic: dict[tuple[str, str], int] = defaultdict(int)
        for log, name, color in rows:
            if log.log_date >= since:
                per_day[log.log_date] += log.minutes
                per_topic[(name, color)] += log.minutes
        return (
            [
                LearningLog(
                    id=log.id,
                    topic=name,
                    color=color,
                    date=log.log_date,
                    minutes=log.minutes,
                    title=log.title,
                    note=log.note,
                )
                for log, name, color in rows[:30]
            ],
            [
                TopicStat(name=n, color=c, minutes=m)
                for (n, c), m in sorted(per_topic.items(), key=lambda kv: -kv[1])
            ],
            [
                HeatDay(date=d, minutes=per_day.get(d, 0))
                for d in (since + timedelta(days=i) for i in range(HEATMAP_DAYS))
            ],
            streaks.current({log.log_date for log, _, _ in rows}, self.today),
        )

    async def add_learning(self, data: LearningCreate) -> LibraryBoard:
        day = data.date or self.today
        if day > self.today:
            raise invalid("You can't log learning for a future day")
        name = data.topic.strip()
        topic = await self.session.scalar(
            select(LearningTopicRow).where(
                LearningTopicRow.user_id == self.user_id,
                func.lower(LearningTopicRow.name) == name.lower(),
            )
        )
        if topic is None:
            count = await self.session.scalar(
                select(func.count()).where(LearningTopicRow.user_id == self.user_id)
            )
            topic = LearningTopicRow(
                user_id=self.user_id,
                name=name,
                color=TOPIC_COLORS[(count or 0) % len(TOPIC_COLORS)],
            )
            self.session.add(topic)
            await self.session.flush()
        await self.logs.add(
            topic_id=topic.id,
            log_date=day,
            minutes=data.minutes,
            title=data.title.strip(),
            note=data.note.strip(),
        )
        return await self.board()

    async def delete_learning(self, log_id: UUID) -> None:
        await self.logs.delete(log_id)
