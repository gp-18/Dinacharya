"""Interview prep (SPEC 3.7): tracks, DSA import, spaced revision, today's prep, mocks."""

import csv
import io
from collections import defaultdict
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import streaks
from app.core.crud import Owned
from app.core.errors import invalid
from app.notes.models import PageRow
from app.notes.schemas import PageCreate
from app.notes.service import NoteService
from app.prep import revision
from app.prep.models import MockInterviewRow, PrepItemRow, PrepReviewRow
from app.prep.schemas import (
    GroupStats,
    MockCreate,
    MockInterview,
    PrepBoard,
    PrepImportResult,
    PrepItem,
    PrepItemCreate,
    PrepItemUpdate,
    ReviewResult,
    Revision,
    TodayPrep,
    TrackStats,
)
from app.prep.starter import STARTER
from app.profiles.schemas import Targets

TRACKS = ("dsa", "hld", "core", "lld", "oop")
MAX_ITEMS = 3000
IMPORT_MAX_BYTES = 1_000_000
NOTES_FOLDER = "Interview prep"
DIFFICULTIES = {"easy", "medium", "hard"}


def percent(done: int, total: int) -> int:
    return round(done * 100 / total) if total else 0


DSA_GOAL = 150
HLD_GOAL = 24
WEIGHTS = {"dsa": 0.4, "hld": 0.25, "lld": 0.15, "mocks": 0.2}
MOCKS_COUNTED = 5


def readiness_of(
    dsa_done: int, hld_done: int, lld: tuple[int, int], mock_scores: list[int]
) -> int | None:
    """Interview readiness (SPEC 3.14): DSA solved / 150, system design topics / 24,
    LLD progress and the average of the last mock interviews, weighted 40/25/15/20."""
    lld_done, lld_total = lld
    if not (dsa_done or hld_done or lld_total or mock_scores):
        return None
    parts = {
        "dsa": min(1.0, dsa_done / DSA_GOAL),
        "hld": min(1.0, hld_done / HLD_GOAL),
        "lld": lld_done / lld_total if lld_total else 0.0,
        "mocks": sum(mock_scores) / (5 * len(mock_scores)) if mock_scores else 0.0,
    }
    return round(100 * sum(WEIGHTS[k] * v for k, v in parts.items()))


async def readiness(session: AsyncSession, user_id: UUID) -> int | None:
    rows = await session.execute(
        select(
            PrepItemRow.track,
            func.count().filter(PrepItemRow.status == "done"),
            func.count(),
        )
        .where(PrepItemRow.user_id == user_id)
        .group_by(PrepItemRow.track)
    )
    counts = {track: (int(d), int(t)) for track, d, t in rows}
    scores = list(
        (
            await session.scalars(
                select(MockInterviewRow.score)
                .where(MockInterviewRow.user_id == user_id)
                .order_by(MockInterviewRow.date.desc())
                .limit(MOCKS_COUNTED)
            )
        ).all()
    )
    return readiness_of(
        counts.get("dsa", (0, 0))[0],
        counts.get("hld", (0, 0))[0],
        counts.get("lld", (0, 0)),
        scores,
    )


class PrepService:
    def __init__(self, session: AsyncSession, user_id: UUID, today: date, targets: Targets) -> None:
        self.session = session
        self.user_id = user_id
        self.today = today
        self.targets = targets
        self.items = Owned(session, user_id, PrepItemRow, "Prep item")
        self.mocks = Owned(session, user_id, MockInterviewRow, "Mock interview")

    # ---------- reading ----------

    async def board(self) -> PrepBoard:
        rows = await self.items.all(order_by=(PrepItemRow.track, PrepItemRow.sort_order))
        reviews = (
            await self.session.scalars(
                select(PrepReviewRow).where(PrepReviewRow.user_id == self.user_id)
            )
        ).all()
        mocks = await self.mocks.all(order_by=(MockInterviewRow.date.desc(),))

        tracks: list[TrackStats] = []
        for track in TRACKS:
            mine = [r for r in rows if r.track == track]
            done = sum(r.status == "done" for r in mine)
            tracks.append(
                TrackStats(
                    track=track, done=done, total=len(mine), percent=percent(done, len(mine))
                )
            )
        groups: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
        for r in rows:
            if r.pattern:
                g = groups[(r.track, r.pattern)]
                g[0] += r.status == "done"
                g[1] += 1

        by_id = {r.id: r for r in rows}
        hard = {rv.item_id for rv in reviews if rv.result == "hard"}
        revise = [
            Revision(
                item_id=rv.item_id,
                title=by_id[rv.item_id].title,
                pattern=by_id[rv.item_id].pattern,
                url=by_id[rv.item_id].url,
                round=rv.round,
                label=revision.label(rv.round),
                due_on=rv.due_on,
                solved_on=by_id[rv.item_id].solved_on,
                struggled_before=rv.item_id in hard,
            )
            for rv in sorted(reviews, key=lambda x: (x.due_on, x.round))
            if rv.done_on is None and rv.due_on <= self.today and rv.item_id in by_id
        ]

        active = {r.solved_on for r in rows if r.solved_on}
        active |= {rv.done_on for rv in reviews if rv.done_on}
        active |= {m.date for m in mocks}
        week_start = self.today - timedelta(days=self.today.weekday())
        return PrepBoard(
            tracks=tracks,
            groups=[
                GroupStats(track=t, name=n, done=d, total=total)
                for (t, n), (d, total) in groups.items()
            ],
            dsa_this_week=sum(
                r.track == "dsa" and r.solved_on is not None and r.solved_on >= week_start
                for r in rows
            ),
            streak=streaks.current(active, self.today),
            best_streak=streaks.best(active),
            readiness=readiness_of(
                tracks[0].done,
                tracks[1].done,
                (tracks[3].done, tracks[3].total),
                [m.score for m in mocks[:MOCKS_COUNTED]],
            )
            or 0,
            revise=revise,
            today=self._today(rows, len(revise)),
            items=[PrepItem.model_validate(r) for r in rows],
            mocks=[MockInterview.model_validate(m) for m in mocks[:20]],
        )

    def _today(self, rows: list[PrepItemRow], reviews_due: int) -> TodayPrep:
        """Built from what's left: the next topic, N problems, revisions and an LLD item."""

        def next_up(track: str) -> PrepItemRow | None:
            done_today = [r for r in rows if r.track == track and r.solved_on == self.today]
            if done_today:
                return done_today[0]
            open_ = [r for r in rows if r.track == track and r.status != "done"]
            return min(open_, key=lambda r: (r.status != "doing", r.sort_order), default=None)

        n = self.targets.dsa_per_day
        solved = [r for r in rows if r.track == "dsa" and r.solved_on == self.today]
        todo = sorted(
            (r for r in rows if r.track == "dsa" and r.status != "done"),
            key=lambda r: (r.status != "doing", r.sort_order),
        )
        dsa = (solved + todo)[: max(n, len(solved))]
        hld, lld = next_up("hld"), next_up("lld")
        return TodayPrep(
            hld=PrepItem.model_validate(hld) if hld else None,
            hld_minutes=self.targets.hld_minutes,
            dsa=[PrepItem.model_validate(r) for r in dsa],
            dsa_target=n,
            reviews_due=reviews_due,
            lld=PrepItem.model_validate(lld) if lld else None,
        )

    # ---------- items ----------

    async def _count(self) -> int:
        return (
            await self.session.scalar(
                select(func.count()).where(PrepItemRow.user_id == self.user_id)
            )
            or 0
        )

    async def _next_order(self, track: str) -> int:
        top = await self.session.scalar(
            select(func.max(PrepItemRow.sort_order)).where(
                PrepItemRow.user_id == self.user_id, PrepItemRow.track == track
            )
        )
        return (top or 0) + 1

    async def create(self, data: PrepItemCreate) -> PrepItem:
        if await self._count() >= MAX_ITEMS:
            raise invalid(f"Prep holds up to {MAX_ITEMS} items")
        row = await self.items.add(
            **data.model_dump(), sort_order=await self._next_order(data.track)
        )
        return PrepItem.model_validate(row)

    async def update(self, item_id: UUID, data: PrepItemUpdate) -> PrepItem:
        changes = data.model_dump(exclude_unset=True)
        row = await self.items.get(item_id)
        was_done = row.status == "done"
        row = await self.items.patch(item_id, changes, not_null={"title", "pattern", "status"})
        if row.status == "done" and not was_done:
            row.solved_on = self.today
            if row.track == "dsa":
                self.session.add(
                    PrepReviewRow(
                        user_id=self.user_id,
                        item_id=row.id,
                        due_on=revision.first_due(self.today),
                        round=1,
                    )
                )
        elif row.status != "done" and was_done:
            row.solved_on = None
            await self.session.execute(
                delete(PrepReviewRow).where(
                    PrepReviewRow.item_id == row.id, PrepReviewRow.done_on.is_(None)
                )
            )
        await self.session.flush()
        return PrepItem.model_validate(row)

    async def delete(self, item_id: UUID) -> None:
        await self.items.delete(item_id)

    async def review(self, item_id: UUID, data: ReviewResult) -> PrepBoard:
        await self.items.get(item_id)
        open_ = await self.session.scalar(
            select(PrepReviewRow)
            .where(
                PrepReviewRow.user_id == self.user_id,
                PrepReviewRow.item_id == item_id,
                PrepReviewRow.done_on.is_(None),
                PrepReviewRow.due_on <= self.today,
            )
            .order_by(PrepReviewRow.due_on)
            .limit(1)
        )
        if open_ is None:
            raise invalid("That problem has no revision due")
        struggled = data.result == "struggled"
        open_.done_on = self.today
        open_.result = "hard" if struggled else "easy"
        nxt = revision.next_review(open_.round, struggled, self.today)
        if nxt:
            self.session.add(
                PrepReviewRow(user_id=self.user_id, item_id=item_id, round=nxt[0], due_on=nxt[1])
            )
        await self.session.flush()
        return await self.board()

    async def starter(self) -> PrepBoard:
        """Fill each empty non-DSA track with the starter topics."""
        have = set(
            (
                await self.session.scalars(
                    select(PrepItemRow.track).where(PrepItemRow.user_id == self.user_id).distinct()
                )
            ).all()
        )
        for track, topics in STARTER.items():
            if track in have:
                continue
            for i, (group, title) in enumerate(topics):
                self.session.add(
                    PrepItemRow(
                        user_id=self.user_id, track=track, title=title, pattern=group, sort_order=i
                    )
                )
        await self.session.flush()
        return await self.board()

    async def import_csv(self, data: bytes) -> PrepImportResult:
        """DSA problems: title, pattern, link, difficulty (header names are flexible)."""
        if len(data) > IMPORT_MAX_BYTES:
            raise invalid("That file is over 1 MB")
        rows = [
            r
            for r in csv.reader(io.StringIO(data.decode("utf-8-sig", "replace")))
            if any(c.strip() for c in r)
        ]
        if len(rows) < 2:
            raise invalid("That file has no rows")
        header = [h.strip().lower() for h in rows[0]]

        def col(*names: str) -> int | None:
            return next((i for i, h in enumerate(header) if h in names), None)

        title_c = col("title", "problem", "name", "question")
        if title_c is None:
            raise invalid("The file needs a Title column")
        pattern_c = col("pattern", "topic", "category")
        url_c = col("link", "url")
        diff_c = col("difficulty", "level")

        def cell(r: list[str], i: int | None) -> str:
            return r[i].strip() if i is not None and i < len(r) else ""

        existing = set(
            (
                await self.session.scalars(
                    select(func.lower(PrepItemRow.title)).where(
                        PrepItemRow.user_id == self.user_id, PrepItemRow.track == "dsa"
                    )
                )
            ).all()
        )
        room = MAX_ITEMS - await self._count()
        order = await self._next_order("dsa")
        added = skipped = 0
        for r in rows[1:]:
            title = cell(r, title_c)[:200]
            if not title or title.lower() in existing or added >= room:
                skipped += 1
                continue
            url = cell(r, url_c)
            diff = cell(r, diff_c).lower()
            existing.add(title.lower())
            self.session.add(
                PrepItemRow(
                    user_id=self.user_id,
                    track="dsa",
                    title=title,
                    pattern=cell(r, pattern_c)[:60],
                    url=url[:500] if url.startswith(("http://", "https://")) else None,
                    difficulty=diff if diff in DIFFICULTIES else None,
                    sort_order=order + added,
                )
            )
            added += 1
        await self.session.flush()
        return PrepImportResult(added=added, skipped=skipped)

    async def note(self, item_id: UUID) -> UUID:
        """The topic's Notes page, made on first use under an "Interview prep" page."""
        row = await self.items.get(item_id)
        notes = NoteService(self.session, self.user_id)
        if row.note_page_id:
            live = await self.session.scalar(
                select(PageRow.id).where(
                    PageRow.id == row.note_page_id, PageRow.trashed_at.is_(None)
                )
            )
            if live:
                return live
        folder = await self.session.scalar(
            select(PageRow.id).where(
                PageRow.user_id == self.user_id,
                PageRow.parent_id.is_(None),
                PageRow.title == NOTES_FOLDER,
                PageRow.trashed_at.is_(None),
            )
        )
        if folder is None:
            folder = (await notes.create(PageCreate(title=NOTES_FOLDER, icon="🎯"))).id
        page = await notes.create(PageCreate(title=row.title, parent_id=folder, template="study"))
        row.note_page_id = page.id
        await self.session.flush()
        return page.id

    # ---------- mocks ----------

    async def add_mock(self, data: MockCreate) -> MockInterview:
        if data.date > self.today:
            raise invalid("A mock interview can't be in the future")
        return MockInterview.model_validate(await self.mocks.add(**data.model_dump()))

    async def delete_mock(self, mock_id: UUID) -> None:
        await self.mocks.delete(mock_id)
