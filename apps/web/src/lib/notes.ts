/** Pure helpers for Notes: the sidebar tree, the outline, drop targets and search snippets. */

import type { PageNode } from "@/lib/api";

export type TreeRow = PageNode & { depth: number; childCount: number };

/** Live pages in tree order, children under their parent; `open` decides which parents show children. */
export function flattenTree(nodes: PageNode[], open: ReadonlySet<string>): TreeRow[] {
  const live = nodes.filter((n) => !n.trashed && !n.archived);
  const ids = new Set(live.map((n) => n.id));
  const children = new Map<string | null, PageNode[]>();
  for (const n of live) {
    const parent = n.parent_id && ids.has(n.parent_id) ? n.parent_id : null;
    children.set(parent, [...(children.get(parent) ?? []), n]);
  }
  for (const list of children.values()) list.sort((a, b) => a.sort_order - b.sort_order);
  const rows: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of children.get(parent) ?? []) {
      const kids = children.get(n.id)?.length ?? 0;
      rows.push({ ...n, depth, childCount: kids });
      if (kids && open.has(n.id) && depth < 30) walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** Ancestors of a page, nearest last, so they can be opened to reveal it. */
export function ancestors(nodes: PageNode[], id: string): string[] {
  const parent = new Map(nodes.map((n) => [n.id, n.parent_id]));
  const out: string[] = [];
  let at = parent.get(id) ?? null;
  while (at && !out.includes(at)) {
    out.unshift(at);
    at = parent.get(at) ?? null;
  }
  return out;
}

export function descendants(nodes: PageNode[], id: string): Set<string> {
  const found = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const at = stack.pop()!;
    for (const n of nodes) {
      if (n.parent_id === at && !found.has(n.id)) {
        found.add(n.id);
        stack.push(n.id);
      }
    }
  }
  return found;
}

export type Drop = "before" | "inside" | "after";

/** Top quarter of a row drops before it, bottom quarter after, the middle nests inside. */
export function dropZone(pointerY: number, top: number, height: number): Drop {
  const at = (pointerY - top) / Math.max(height, 1);
  return at < 0.25 ? "before" : at > 0.75 ? "after" : "inside";
}

/** Where a dragged page lands: new parent and index among its new siblings. */
export function dropTarget(nodes: PageNode[], target: PageNode, zone: Drop, dragged: string) {
  if (zone === "inside") {
    const count = nodes.filter((n) => n.parent_id === target.id && !n.trashed && n.id !== dragged).length;
    return { parent_id: target.id, index: count };
  }
  const siblings = nodes
    .filter((n) => n.parent_id === target.parent_id && !n.trashed && n.id !== dragged)
    .sort((a, b) => a.sort_order - b.sort_order);
  const at = siblings.findIndex((n) => n.id === target.id);
  return { parent_id: target.parent_id, index: zone === "before" ? at : at + 1 };
}

type Doc = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Doc[] };

const textOf = (node: Doc): string =>
  node.text ?? (node.type === "mention" ? String(node.attrs?.label ?? "") : (node.content ?? []).map(textOf).join(""));

/** "On this page": headings in order, with their position among headings. */
export function outline(doc: unknown): { level: number; text: string; index: number }[] {
  const out: { level: number; text: string; index: number }[] = [];
  for (const block of (doc as Doc)?.content ?? []) {
    if (block.type === "heading") {
      const text = textOf(block).trim();
      if (text) out.push({ level: Number(block.attrs?.level ?? 1), text, index: out.length });
    }
  }
  return out;
}

/** "a [[token]] bucket" -> [{text:"a "},{text:"token",hit:true},{text:" bucket"}] */
export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  return snippet
    .split(/(\[\[.*?\]\])/)
    .filter(Boolean)
    .map((part) => (part.startsWith("[[") && part.endsWith("]]") ? { text: part.slice(2, -2), hit: true } : { text: part, hit: false }));
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "10 minutes ago", "yesterday", "just now". */
export function editedAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return "just now";
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
  return format.format(-Math.max(1, Math.round(seconds / 60)), "minute");
}

/** Tags typed as "#prep, system design" -> ["prep", "system-design"]. */
export function parseTags(input: string): string[] {
  const tags = input
    .split(/[,\s]+(?=#)|,/)
    .map((t) => t.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-"))
    .filter(Boolean)
    .map((t) => t.slice(0, 40));
  return [...new Set(tags)].slice(0, 20);
}
