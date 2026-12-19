import { describe, expect, it } from "vitest";

import type { PageNode } from "@/lib/api";

import { ancestors, descendants, dropTarget, dropZone, editedAgo, flattenTree, outline, parseTags, snippetParts } from "./notes";

const node = (id: string, parent_id: string | null, sort_order: number, extra: Partial<PageNode> = {}): PageNode => ({
  id,
  parent_id,
  title: id,
  icon: null,
  favourite: false,
  archived: false,
  trashed: false,
  sort_order,
  updated_at: "2026-12-19T10:00:00Z",
  ...extra,
});

const NODES = [
  node("work", null, 0),
  node("b", "work", 1),
  node("a", "work", 0),
  node("deep", "a", 0),
  node("home", null, 1),
  node("gone", null, 2, { trashed: true }),
];

describe("tree", () => {
  it("flattens in order and only opens what is open", () => {
    expect(flattenTree(NODES, new Set()).map((r) => r.id)).toEqual(["work", "home"]);
    const rows = flattenTree(NODES, new Set(["work", "a"]));
    expect(rows.map((r) => [r.id, r.depth])).toEqual([
      ["work", 0],
      ["a", 1],
      ["deep", 2],
      ["b", 1],
      ["home", 0],
    ]);
    expect(rows[0].childCount).toBe(2);
  });

  it("finds ancestors and descendants", () => {
    expect(ancestors(NODES, "deep")).toEqual(["work", "a"]);
    expect([...descendants(NODES, "work")].sort()).toEqual(["a", "b", "deep"]);
  });

  it("works out drop zones and targets", () => {
    expect(dropZone(102, 100, 40)).toBe("before");
    expect(dropZone(120, 100, 40)).toBe("inside");
    expect(dropZone(138, 100, 40)).toBe("after");
    expect(dropTarget(NODES, NODES[2], "before", "b")).toEqual({ parent_id: "work", index: 0 });
    expect(dropTarget(NODES, NODES[2], "after", "home")).toEqual({ parent_id: "work", index: 1 });
    expect(dropTarget(NODES, NODES[0], "inside", "home")).toEqual({ parent_id: "work", index: 2 });
  });
});

describe("content helpers", () => {
  it("lists headings for the outline", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Algorithms" }] },
        { type: "paragraph", content: [{ type: "text", text: "x" }] },
        { type: "heading", attrs: { level: 3 }, content: [] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "To do" }] },
      ],
    };
    expect(outline(doc)).toEqual([
      { level: 2, text: "Algorithms", index: 0 },
      { level: 3, text: "To do", index: 1 },
    ]);
  });

  it("splits search snippets and tags", () => {
    expect(snippetParts("a [[token]] bucket")).toEqual([
      { text: "a ", hit: false },
      { text: "token", hit: true },
      { text: " bucket", hit: false },
    ]);
    expect(parseTags("#Prep, system design, #prep")).toEqual(["prep", "system-design"]);
  });

  it("says when a page was edited", () => {
    const now = new Date("2026-12-19T10:00:00Z");
    expect(editedAgo("2026-12-19T09:59:40Z", now)).toBe("just now");
    expect(editedAgo("2026-12-19T09:50:00Z", now)).toBe("10 minutes ago");
    expect(editedAgo("2026-12-18T09:00:00Z", now)).toBe("yesterday");
  });
});
