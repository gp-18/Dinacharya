"""Phase 8: Notes (SPEC 3.11)."""

import io
import zipfile
from typing import Any
from uuid import UUID

import pytest
from httpx import AsyncClient

from app.main import app
from app.notes import convert
from app.notes.importer import clean
from app.notes.storage import get_image_store
from app.notes.templates import TEMPLATES, template
from tests.conftest import Headers, NewUser

MD = """# Rate limiting

Intro with **bold**, *italic*, `code` and a [link](https://example.com).

## Token bucket

- one
  - nested
- two

1. first
2. second

- [ ] open task
- [x] done task

> A quote

```python
print("hi")
```

| Algo | Burst |
| --- | --- |
| Token | yes |

---
"""


# ---------- conversion ----------


def test_markdown_round_trip_keeps_structure() -> None:
    title, doc = convert.from_markdown(MD)
    assert title == "Rate limiting"
    types = [b["type"] for b in doc["content"]]
    assert types == [
        "paragraph",
        "heading",
        "bulletList",
        "orderedList",
        "taskList",
        "blockquote",
        "codeBlock",
        "table",
        "horizontalRule",
    ]
    assert convert.headings(doc) == [(2, "Token bucket")]
    out = convert.to_markdown(doc, title)
    for piece in [
        "# Rate limiting",
        "**bold**",
        "*italic*",
        "`code`",
        "[link](https://example.com)",
        "## Token bucket",
        "  - nested",
        "1. first",
        "- [ ] open task",
        "- [x] done task",
        "> A quote",
        "```python",
        "| Algo | Burst |",
        "---",
    ]:
        assert piece in out, piece
    # A second pass is stable.
    assert convert.to_markdown(convert.from_markdown(out)[1], title) == out


def test_plain_text_mentions_and_unsafe_links() -> None:
    doc: dict[str, Any] = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [
                    {"type": "text", "text": "See "},
                    {"type": "mention", "attrs": {"kind": "todo", "id": "abc", "label": "Revise"}},
                ],
            }
        ],
    }
    assert "Revise" in convert.plain_text(doc)
    assert convert.mentions(doc) == {("todo", "abc")}
    bad = convert.inline("[x](javascript:alert(1))")
    assert not any(m.get("type") == "link" for n in bad for m in n.get("marks", []))


def test_templates_and_notion_names() -> None:
    for key in TEMPLATES:
        found = template(key)
        assert found and found[0] and found[1]["content"]
    assert template("nope") is None
    assert clean("Interview prep 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d") == "Interview prep"


# ---------- API ----------


async def make(client: AsyncClient, me: Headers, **body: Any) -> dict[str, Any]:
    res = await client.post("/api/notes", json=body, headers=me)
    assert res.status_code == 201, res.text
    data: dict[str, Any] = res.json()
    return data


def para(*nodes: dict[str, Any]) -> dict[str, Any]:
    return {"type": "doc", "content": [{"type": "paragraph", "content": list(nodes)}]}


@pytest.mark.anyio
async def test_tree_move_and_privacy(client: AsyncClient, new_user: NewUser) -> None:
    me, other = await new_user(), await new_user()
    work = await make(client, me, title="Work")
    a = await make(client, me, title="A", parent_id=work["id"])
    b = await make(client, me, title="B", parent_id=work["id"])
    assert b["breadcrumbs"] == [{"id": work["id"], "title": "Work"}]

    # Reorder: B first.
    tree = (
        await client.post(
            f"/api/notes/{b['id']}/move", json={"parent_id": work["id"], "index": 0}, headers=me
        )
    ).json()
    kids = sorted((n for n in tree if n["parent_id"] == work["id"]), key=lambda n: n["sort_order"])
    assert [n["title"] for n in kids] == ["B", "A"]

    # A page can't go inside its own child.
    res = await client.post(
        f"/api/notes/{work['id']}/move", json={"parent_id": a["id"], "index": 0}, headers=me
    )
    assert res.status_code == 422

    assert (await client.get(f"/api/notes/{work['id']}", headers=other)).status_code == 404
    assert (await client.get("/api/notes/tree", headers=other)).json() == []
    res = await client.post(
        "/api/notes", json={"title": "x", "parent_id": work["id"]}, headers=other
    )
    assert res.status_code == 404


@pytest.mark.anyio
async def test_autosave_links_versions_and_search(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    target = await make(client, me, title="System design")
    todo = (
        await client.post(
            "/api/todos", json={"title": "Revise caching", "date": "2026-12-19"}, headers=me
        )
    ).json()
    page = await make(client, me, title="Rate limiting", template="study")
    assert page["content"]["content"]

    content = para(
        {"type": "text", "text": "Token bucket allows bursts. See "},
        {
            "type": "mention",
            "attrs": {"kind": "page", "id": target["id"], "label": "System design"},
        },
        {"type": "mention", "attrs": {"kind": "todo", "id": todo["id"], "label": "Revise caching"}},
    )
    res = await client.patch(
        f"/api/notes/{page['id']}",
        json={"content": content, "tags": ["#DSA", "dsa", "Prep"]},
        headers=me,
    )
    assert res.status_code == 200, res.text
    assert res.json()["tags"] == ["dsa", "prep"]

    back = (await client.get(f"/api/notes/{target['id']}", headers=me)).json()["backlinks"]
    assert [b["title"] for b in back] == ["Rate limiting"]
    linked = (await client.get(f"/api/notes/linked?kind=todo&id={todo['id']}", headers=me)).json()
    assert [b["id"] for b in linked] == [page["id"]]

    # Saves within two minutes share one version.
    await client.patch(
        f"/api/notes/{page['id']}",
        json={"content": para({"type": "text", "text": "Leaky bucket smooths."})},
        headers=me,
    )
    versions = (await client.get(f"/api/notes/{page['id']}/versions", headers=me)).json()
    assert len(versions) == 1

    hits = (await client.get("/api/notes/search?q=leak", headers=me)).json()
    assert [h["id"] for h in hits] == [page["id"]]
    assert "[[" in hits[0]["snippet"]
    allhits = (await client.get("/api/search?q=leaky", headers=me)).json()
    assert any(h["kind"] == "note" for h in allhits)

    # Links are rebuilt on save: the mentions are gone now.
    assert (await client.get(f"/api/notes/{target['id']}", headers=me)).json()["backlinks"] == []

    mentions = (await client.get("/api/notes/mentions?q=revise", headers=me)).json()
    assert [(m["kind"], m["label"]) for m in mentions] == [("todo", "Revise caching")]

    md = await client.get(f"/api/notes/{page['id']}/markdown", headers=me)
    assert md.status_code == 200 and md.text.startswith("# Rate limiting")


@pytest.mark.anyio
async def test_trash_restore_and_delete(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    parent = await make(client, me, title="Old")
    child = await make(client, me, title="Child", parent_id=parent["id"])
    assert (await client.delete(f"/api/notes/{parent['id']}", headers=me)).status_code == 422
    assert (await client.post(f"/api/notes/{parent['id']}/trash", headers=me)).status_code == 204
    tree = {n["id"]: n for n in (await client.get("/api/notes/tree", headers=me)).json()}
    assert tree[child["id"]]["trashed"] is True
    assert (await client.get("/api/notes/search?q=child", headers=me)).json() == []

    await client.post(f"/api/notes/{parent['id']}/restore", headers=me)
    tree = {n["id"]: n for n in (await client.get("/api/notes/tree", headers=me)).json()}
    assert not tree[child["id"]]["trashed"]

    await client.post(f"/api/notes/{child['id']}/trash", headers=me)
    assert (await client.delete("/api/notes/trash", headers=me)).json() == {"deleted": 1}
    assert (await client.get(f"/api/notes/{child['id']}", headers=me)).status_code == 404


class FakeStore:
    enabled = True

    def __init__(self) -> None:
        self.saved: list[str] = []

    async def put(self, user_id: UUID, name: str, data: bytes) -> str | None:
        self.saved.append(name)
        return f"storage:note-images/{user_id}/{name}"


def notion_zip() -> bytes:
    buf = io.BytesIO()
    hid = "0123456789abcdef0123456789abcdef"
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(f"Work {hid}.md", "# Work\n\nTop page\n")
        z.writestr(
            f"Work {hid}/Interview prep {hid}.md",
            f"# Interview prep\n\n- [ ] Revise\n\n![diagram](Interview%20prep%20{hid}/pic.png)\n",
        )
        z.writestr(f"Work {hid}/Interview prep {hid}/pic.png", b"\x89PNG fake")
        z.writestr(f"Work {hid}/Tasks {hid}.csv", "Name,Status\nRead,Done\n")
        z.writestr(f"Work {hid}/Tasks {hid}_all.csv", "Name,Status\nRead,Done\n")
    return buf.getvalue()


@pytest.mark.anyio
async def test_notion_import(client: AsyncClient, new_user: NewUser) -> None:
    me = await new_user()
    store = FakeStore()
    app.dependency_overrides[get_image_store] = lambda: store
    try:
        res = await client.post(
            "/api/notes/import",
            files={"file": ("export.zip", notion_zip(), "application/zip")},
            headers=me,
        )
    finally:
        app.dependency_overrides.pop(get_image_store, None)
    assert res.status_code == 200, res.text
    summary = res.json()
    assert (summary["pages"], summary["images"], summary["skipped_images"]) == (3, 1, 0)

    tree = (await client.get("/api/notes/tree", headers=me)).json()
    by_title = {n["title"]: n for n in tree}
    assert by_title["Work"]["parent_id"] == summary["root_id"]
    assert by_title["Interview prep"]["parent_id"] == by_title["Work"]["id"]
    assert by_title["Tasks"]["parent_id"] == by_title["Work"]["id"]
    prep = (await client.get(f"/api/notes/{by_title['Interview prep']['id']}", headers=me)).json()
    types = [b["type"] for b in prep["content"]["content"]]
    assert types == ["taskList", "image"]
    assert prep["content"]["content"][1]["attrs"]["src"].startswith("storage:note-images/")
    tasks = (await client.get(f"/api/notes/{by_title['Tasks']['id']}", headers=me)).json()
    assert tasks["content"]["content"][0]["type"] == "table"

    bad = await client.post(
        "/api/notes/import", files={"file": ("x.zip", b"nope", "application/zip")}, headers=me
    )
    assert bad.status_code == 422
