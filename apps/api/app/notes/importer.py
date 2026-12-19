"""Notion import: the Markdown & CSV export zip becomes a page tree (SPEC 3.11).

Notion names every file "<Title> <32-hex id>.md" and puts a page's children in a
folder with the same name. Databases come out as CSV files and become table pages.
"""

import csv
import io
import posixpath
import re
import secrets
import zipfile
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import unquote
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import invalid
from app.notes import convert
from app.notes.models import PageRow
from app.notes.schemas import ImportSummary
from app.notes.storage import ImageStore

MAX_ZIP_BYTES = 50_000_000
MAX_UNPACKED = 200_000_000
MAX_FILES = 2000
MAX_IMAGE_BYTES = 5_000_000
NOTION_ID = re.compile(r"\s+[0-9a-f]{32}$", re.I)


def clean(name: str) -> str:
    """'Interview prep 1a2b…(32 hex)' -> 'Interview prep'."""
    return NOTION_ID.sub("", name).strip() or "Untitled"


@dataclass
class _Node:
    key: str  # path without extension, e.g. "Work abc/Notes def"
    title: str
    md: str | None = None
    csv: str | None = None
    children: list["_Node"] = field(default_factory=list)


def _tree(names: dict[str, bytes]) -> list[_Node]:
    nodes: dict[str, _Node] = {}

    def node(key: str) -> _Node:
        if key not in nodes:
            nodes[key] = _Node(key=key, title=clean(posixpath.basename(key)))
        return nodes[key]

    for path, data in names.items():
        stem, ext = posixpath.splitext(path)
        ext = ext.lower()
        if ext == ".md":
            node(stem).md = data.decode("utf-8", "replace")
        elif ext == ".csv" and not stem.endswith("_all"):
            node(stem).csv = data.decode("utf-8-sig", "replace")
    # Folders without their own page (e.g. the export's top folder) still hold children.
    for key in list(nodes):
        parent = posixpath.dirname(key)
        while parent and parent not in nodes:
            node(parent)
            parent = posixpath.dirname(parent)
    roots: list[_Node] = []
    for key in sorted(nodes):
        parent = posixpath.dirname(key)
        (nodes[parent].children if parent in nodes else roots).append(nodes[key])
    return roots


class NotionImporter:
    def __init__(self, session: AsyncSession, user_id: UUID, store: ImageStore) -> None:
        self.session = session
        self.user_id = user_id
        self.store = store
        self.files: dict[str, bytes] = {}
        self.images = 0
        self.skipped = 0
        self.pages = 0
        self.batch = secrets.token_hex(4)

    async def run(self, data: bytes) -> ImportSummary:
        if len(data) > MAX_ZIP_BYTES:
            raise invalid("That zip is over 50 MB; export a smaller part of your workspace")
        self.files = self._unpack(data)
        roots = _tree(self.files)
        if not roots:
            raise invalid(
                "No Markdown or CSV pages in that zip. Export from Notion as 'Markdown & CSV'."
            )
        top = await self._add(None, "Imported from Notion", convert.from_markdown("")[1], 0)
        for i, root in enumerate(roots):
            await self._walk(root, top.id, i)
        return ImportSummary(
            pages=self.pages, images=self.images, skipped_images=self.skipped, root_id=top.id
        )

    def _unpack(self, data: bytes) -> dict[str, bytes]:
        try:
            archive = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile as e:
            raise invalid("That file isn't a zip") from e
        infos = [i for i in archive.infolist() if not i.is_dir()]
        if len(infos) > MAX_FILES:
            raise invalid(f"That zip has more than {MAX_FILES} files")
        if sum(i.file_size for i in infos) > MAX_UNPACKED:
            raise invalid("That zip unpacks to more than 200 MB")
        files: dict[str, bytes] = {}
        for info in infos:
            name = posixpath.normpath(info.filename.replace("\\", "/")).lstrip("/")
            if name.startswith("..") or name.startswith("__MACOSX"):
                continue
            if name.lower().endswith(".zip"):  # Notion nests a zip in large exports
                files.update(self._unpack(archive.read(info)))
                continue
            files[name] = archive.read(info)
        return files

    async def _walk(self, node: _Node, parent_id: UUID, index: int) -> None:
        if node.md is not None:
            images: list[tuple[str, str]] = []

            def resolve(src: str, alt: str) -> dict[str, Any] | None:
                images.append((src, alt))
                return {
                    "type": "image",
                    "attrs": {"src": f"pending:{len(images) - 1}", "alt": alt or None},
                }

            title, doc = convert.from_markdown(node.md, resolve)
            if images:
                doc = await self._store_images(doc, images, posixpath.dirname(node.key))
        elif node.csv is not None:
            rows = list(csv.reader(io.StringIO(node.csv)))
            title, doc = (
                "",
                {
                    "type": "doc",
                    "content": [convert.table(rows)] if rows else [{"type": "paragraph"}],
                },
            )
        else:
            title, doc = "", {"type": "doc", "content": [{"type": "paragraph"}]}
        page = await self._add(parent_id, title or node.title, doc, index)
        for i, child in enumerate(node.children):
            await self._walk(child, page.id, i)

    async def _store_images(
        self, doc: dict[str, Any], images: list[tuple[str, str]], folder: str
    ) -> dict[str, Any]:
        srcs: list[str | None] = []
        for n, (src, _alt) in enumerate(images):
            stored = None
            if not src.startswith(("http://", "https://", "data:")):
                path = posixpath.normpath(posixpath.join(folder, unquote(src)))
                data = self.files.get(path)
                if data is not None and len(data) <= MAX_IMAGE_BYTES and self.store.enabled:
                    ext = path.rsplit(".", 1)[-1].lower()
                    stored = await self.store.put(
                        self.user_id, f"notion-{self.batch}-{self.pages}-{n}.{ext}", data
                    )
            elif src.startswith("https://"):
                stored = src
            srcs.append(stored)
            if stored and stored.startswith("storage:"):
                self.images += 1
            elif not stored:
                self.skipped += 1

        def fix(node: Any) -> Any:
            if isinstance(node, dict):
                if node.get("type") == "image" and str(
                    node.get("attrs", {}).get("src", "")
                ).startswith("pending:"):
                    src = srcs[int(node["attrs"]["src"].split(":")[1])]
                    return {**node, "attrs": {**node["attrs"], "src": src}} if src else None
                out = {k: fix(v) for k, v in node.items()}
                if isinstance(out.get("content"), list):
                    out["content"] = [c for c in out["content"] if c is not None] or (
                        [{"type": "paragraph"}] if node.get("type") == "doc" else []
                    )
                return out
            if isinstance(node, list):
                return [fix(c) for c in node]
            return node

        result: dict[str, Any] = fix(doc)
        return result

    async def _add(
        self, parent_id: UUID | None, title: str, doc: dict[str, Any], index: int
    ) -> PageRow:
        row = PageRow(
            user_id=self.user_id,
            parent_id=parent_id,
            title=title[:200],
            content=doc,
            text=convert.plain_text(doc),
            sort_order=index,
        )
        self.session.add(row)
        await self.session.flush()
        if parent_id is not None:
            self.pages += 1
        return row
