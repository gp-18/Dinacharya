"""TipTap JSON <-> Markdown (SPEC 3.11): Markdown export per page, Notion import, and the
plain text that search reads. Pure functions; unknown nodes degrade to their text."""

import re
from collections.abc import Callable, Iterable
from typing import Any

Node = dict[str, Any]
MAX_DEPTH = 40


# ---------- reading the tree ----------


def walk(node: Node, depth: int = 0) -> Iterable[Node]:
    if depth > MAX_DEPTH:
        return
    yield node
    for child in node.get("content") or []:
        if isinstance(child, dict):
            yield from walk(child, depth + 1)


def plain_text(doc: Node) -> str:
    """Every text and mention label, one block per line."""
    lines: list[str] = []

    def block(node: Node, depth: int) -> None:
        if depth > MAX_DEPTH:
            return
        parts = [
            _inline_text(c)
            for c in node.get("content") or []
            if isinstance(c, dict) and _is_inline(c)
        ]
        if parts:
            lines.append("".join(parts))
        for child in node.get("content") or []:
            if isinstance(child, dict) and not _is_inline(child):
                block(child, depth + 1)

    block(doc, 0)
    return "\n".join(line for line in lines if line.strip())[:200_000]


def mentions(doc: Node) -> set[tuple[str, str]]:
    """(kind, id) for every @-link in the document."""
    found = set()
    for node in walk(doc):
        if node.get("type") == "mention":
            attrs = node.get("attrs") or {}
            kind, ident = attrs.get("kind") or "page", attrs.get("id")
            if isinstance(ident, str) and kind in ("page", "todo", "goal", "person"):
                found.add((kind, ident))
    return found


def headings(doc: Node) -> list[tuple[int, str]]:
    return [
        (
            int((n.get("attrs") or {}).get("level", 1)),
            "".join(_inline_text(c) for c in n.get("content") or []),
        )
        for n in walk(doc)
        if n.get("type") == "heading"
    ]


def _is_inline(node: Node) -> bool:
    return node.get("type") in ("text", "mention", "hardBreak")


def _inline_text(node: Node) -> str:
    kind = node.get("type")
    if kind == "text":
        return str(node.get("text", ""))
    if kind == "mention":
        return "@" + str((node.get("attrs") or {}).get("label") or "")
    if kind == "hardBreak":
        return "\n"
    return ""


# ---------- TipTap -> Markdown ----------


def to_markdown(doc: Node, title: str = "") -> str:
    out = [f"# {title}", ""] if title else []
    for node in doc.get("content") or []:
        out.extend(_block_md(node, 0))
    return "\n".join(_collapse(out)).strip() + "\n"


def _collapse(lines: list[str]) -> list[str]:
    result: list[str] = []
    for line in lines:
        if line == "" and result and result[-1] == "":
            continue
        result.append(line)
    return result


def _inline_md(nodes: list[Node]) -> str:
    out = []
    for n in nodes:
        if n.get("type") == "text":
            text = str(n.get("text", ""))
            for mark in n.get("marks") or []:
                kind = mark.get("type")
                if kind == "bold":
                    text = f"**{text}**"
                elif kind == "italic":
                    text = f"*{text}*"
                elif kind == "strike":
                    text = f"~~{text}~~"
                elif kind == "code":
                    text = f"`{text}`"
                elif kind == "link":
                    text = f"[{text}]({(mark.get('attrs') or {}).get('href', '')})"
            out.append(text)
        else:
            out.append(_inline_text(n).replace("\n", "  \n"))
    return "".join(out)


def _block_md(node: Node, indent: int) -> list[str]:
    kind = node.get("type")
    content: list[Node] = [c for c in node.get("content") or [] if isinstance(c, dict)]
    pad = "  " * indent
    if kind == "paragraph":
        return [pad + _inline_md(content), ""]
    if kind == "heading":
        level = int((node.get("attrs") or {}).get("level", 1))
        return ["#" * min(max(level, 1), 6) + " " + _inline_md(content), ""]
    if kind in ("bulletList", "orderedList", "taskList"):
        lines = []
        for i, item in enumerate(content, 1):
            if kind == "orderedList":
                marker = f"{i}."
            elif kind == "taskList":
                marker = "- [x]" if (item.get("attrs") or {}).get("checked") else "- [ ]"
            else:
                marker = "-"
            lines.extend(_list_item_md(item, marker, indent))
        return [*lines, ""]
    if kind == "blockquote":
        inner = [line for c in content for line in _block_md(c, 0)]
        return [*(f"{pad}> {line}".rstrip() for line in inner if line != ""), ""]
    if kind == "callout":
        inner = [line for c in content for line in _block_md(c, 0)]
        return [*(f"> {line}".rstrip() for line in inner if line != ""), ""]
    if kind == "codeBlock":
        lang = (node.get("attrs") or {}).get("language") or ""
        return [f"```{lang}", _inline_md(content), "```", ""]
    if kind == "horizontalRule":
        return ["---", ""]
    if kind == "image":
        attrs = node.get("attrs") or {}
        return [f"![{attrs.get('alt') or ''}]({attrs.get('src') or ''})", ""]
    if kind == "details":
        lines = []
        for c in content:
            if c.get("type") == "detailsSummary":
                lines.append(f"**{_inline_md(c.get('content') or [])}**")
            else:
                lines.extend(
                    line for cc in c.get("content") or [] for line in _block_md(cc, indent)
                )
        return [*lines, ""]
    if kind == "table":
        rows = [[_cell_md(cell) for cell in row.get("content") or []] for row in content]
        if not rows:
            return []
        width = max(len(r) for r in rows)
        rows = [r + [""] * (width - len(r)) for r in rows]
        lines = ["| " + " | ".join(rows[0]) + " |", "|" + " --- |" * width]
        lines += ["| " + " | ".join(r) + " |" for r in rows[1:]]
        return [*lines, ""]
    # Unknown block: keep its text.
    text = plain_text(node)
    return [text, ""] if text else []


def _cell_md(cell: Node) -> str:
    return " ".join(_inline_md(p.get("content") or []) for p in cell.get("content") or []).replace(
        "|", "\\|"
    )


def _list_item_md(item: Node, marker: str, indent: int) -> list[str]:
    pad = "  " * indent
    lines: list[str] = []
    first = True
    for child in item.get("content") or []:
        if child.get("type") == "paragraph" and first:
            lines.append(f"{pad}{marker} {_inline_md(child.get('content') or [])}")
            first = False
        else:
            lines.extend(line for line in _block_md(child, indent + 1) if line != "")
    if first:
        lines.append(f"{pad}{marker}")
    return lines


# ---------- Markdown -> TipTap ----------

INLINE = re.compile(
    r"(?P<code>`[^`]+`)|(?P<bold>\*\*[^*]+\*\*|__[^_]+__)|(?P<strike>~~[^~]+~~)"
    r"|(?P<italic>\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(?P<link>\[[^\]]*\]\([^)\s]+\))"
)
LIST_ITEM = re.compile(
    r"^(?P<indent>\s*)(?P<marker>[-*+]|\d+[.)])(?:\s+|$)(?P<task>\[[ xX]\](?:\s+|$))?(?P<text>.*)$"
)


def inline(text: str) -> list[Node]:
    """Markdown inline marks to TipTap text nodes."""
    nodes: list[Node] = []
    pos = 0
    for m in INLINE.finditer(text):
        if m.start() > pos:
            nodes.append({"type": "text", "text": text[pos : m.start()]})
        token = m.group(0)
        if m.lastgroup == "code":
            nodes.append({"type": "text", "text": token[1:-1], "marks": [{"type": "code"}]})
        elif m.lastgroup == "bold":
            nodes.append({"type": "text", "text": token[2:-2], "marks": [{"type": "bold"}]})
        elif m.lastgroup == "strike":
            nodes.append({"type": "text", "text": token[2:-2], "marks": [{"type": "strike"}]})
        elif m.lastgroup == "italic":
            nodes.append({"type": "text", "text": token[1:-1], "marks": [{"type": "italic"}]})
        else:
            label, href = re.match(r"\[([^\]]*)\]\(([^)\s]+)\)", token).groups()  # type: ignore[union-attr]
            safe = href if re.match(r"^(https?:|mailto:|/|#)", href) else ""
            node: Node = {"type": "text", "text": label or href}
            if safe:
                node["marks"] = [{"type": "link", "attrs": {"href": safe}}]
            nodes.append(node)
        pos = m.end()
    if pos < len(text):
        nodes.append({"type": "text", "text": text[pos:]})
    return [n for n in nodes if n.get("text")]


def _para(text: str) -> Node:
    content = inline(text.strip())
    return {"type": "paragraph", "content": content} if content else {"type": "paragraph"}


ImageResolver = Callable[[str, str], Node | None]


def from_markdown(md: str, image: ImageResolver | None = None) -> tuple[str, Node]:
    """(title, doc). The first `# heading` becomes the title, as in Notion's export."""
    lines = md.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    title = ""
    while lines and not lines[0].strip():
        lines.pop(0)
    if lines and re.match(r"^#\s+", lines[0]):
        title = re.sub(r"^#\s+", "", lines.pop(0)).strip()
    blocks: list[Node] = []
    i = 0
    paragraph: list[str] = []

    def flush() -> None:
        if paragraph:
            blocks.append(_para(" ".join(s.strip() for s in paragraph)))
            paragraph.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            flush()
            i += 1
        elif stripped.startswith("```"):
            flush()
            lang = stripped[3:].strip()
            code = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            i += 1
            node: Node = {"type": "codeBlock", "attrs": {"language": lang or None}}
            if code:
                node["content"] = [{"type": "text", "text": "\n".join(code)}]
            blocks.append(node)
        elif m := re.match(r"^(#{1,6})\s+(.*)$", stripped):
            flush()
            level = min(len(m.group(1)), 3)
            blocks.append(
                {"type": "heading", "attrs": {"level": level}, "content": inline(m.group(2))}
            )
            i += 1
        elif re.match(r"^(-{3,}|\*{3,}|_{3,})$", stripped):
            flush()
            blocks.append({"type": "horizontalRule"})
            i += 1
        elif m := re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", stripped):
            flush()
            resolved = image(m.group(2), m.group(1)) if image else None
            if resolved:
                blocks.append(resolved)
            i += 1
        elif stripped.startswith(">") or stripped.startswith("<aside"):
            flush()
            quote = []
            if stripped.startswith("<aside"):
                i += 1
                while i < len(lines) and "</aside>" not in lines[i]:
                    quote.append(lines[i].strip())
                    i += 1
                i += 1
            else:
                while i < len(lines) and lines[i].strip().startswith(">"):
                    quote.append(lines[i].strip()[1:].strip())
                    i += 1
            inner = [_para(q) for q in quote if q]
            blocks.append({"type": "blockquote", "content": inner or [{"type": "paragraph"}]})
        elif (
            stripped.startswith("|")
            and i + 1 < len(lines)
            and re.match(r"^\|?\s*:?-{3,}", lines[i + 1].strip())
        ):
            flush()
            rows = [stripped]
            i += 2
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i].strip())
                i += 1
            blocks.append(table([_cells(r) for r in rows]))
        elif LIST_ITEM.match(line):
            flush()
            block, i = _list(lines, i)
            blocks.append(block)
        else:
            paragraph.append(line)
            i += 1
    flush()
    return title, {"type": "doc", "content": blocks or [{"type": "paragraph"}]}


def _cells(row: str) -> list[str]:
    inner = row.strip().strip("|")
    return [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", inner)]


def table(rows: list[list[str]], max_rows: int = 200, max_cols: int = 20) -> Node:
    rows = [r[:max_cols] for r in rows[:max_rows]]
    width = max((len(r) for r in rows), default=1)

    def cell(text: str, header: bool) -> Node:
        return {"type": "tableHeader" if header else "tableCell", "content": [_para(text)]}

    return {
        "type": "table",
        "content": [
            {"type": "tableRow", "content": [cell(t, i == 0) for t in r + [""] * (width - len(r))]}
            for i, r in enumerate(rows)
        ],
    }


def _list_kind(m: re.Match[str]) -> str:
    if m.group("task") is not None:
        return "taskList"
    return "orderedList" if m.group("marker")[0].isdigit() else "bulletList"


def _list(lines: list[str], i: int) -> tuple[Node, int]:
    first = LIST_ITEM.match(lines[i])
    assert first is not None  # noqa: S101  (callers check)
    base = len(first.group("indent").expandtabs(4))
    kind = _list_kind(first)
    task = kind == "taskList"
    items: list[Node] = []
    while i < len(lines):
        m = LIST_ITEM.match(lines[i])
        if not lines[i].strip():
            # A blank line ends the list unless the next line continues it.
            nxt = LIST_ITEM.match(lines[i + 1]) if i + 1 < len(lines) else None
            deeper = nxt and len(nxt.group("indent").expandtabs(4)) > base
            if nxt and (
                deeper
                or (len(nxt.group("indent").expandtabs(4)) == base and _list_kind(nxt) == kind)
            ):
                i += 1
                continue
            break
        if m is None:
            if items and lines[i].startswith(" " * (base + 2)):
                items[-1]["content"].append(_para(lines[i]))
                i += 1
                continue
            break
        indent = len(m.group("indent").expandtabs(4))
        if indent < base or (indent == base and _list_kind(m) != kind):
            break
        if indent > base and items:
            child, i = _list(lines, i)
            items[-1]["content"].append(child)
            continue
        item: Node = {
            "type": "taskItem" if task else "listItem",
            "content": [_para(m.group("text"))],
        }
        if task:
            item["attrs"] = {"checked": (m.group("task") or "").strip().lower() == "[x]"}
        items.append(item)
        i += 1
    return {"type": kind, "content": items}, i
