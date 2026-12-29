/** What "Your day" draws: time blocks, to-dos with a time and calendar items, as one list. Pure. */

import type { CalendarItem, TimeBlock, Todo } from "@/lib/api";

import { unitMinutes } from "./goals";
import { type Span, toMinutes } from "./timeline";

/** How long something without an end or an estimate is drawn. */
export const DEFAULT_LENGTH = 30;
/** Anything shorter is drawn this long, so its title can be read. */
export const MIN_DRAWN = 30;
/** A suggested slot starts at least this long from now, so its 10-minute reminder still comes. */
const LEAD = 15;

/** How long a to-do takes: its estimate, else today's share when that's a time ("1 h"), else half an hour. */
export function todoLength(todo: Pick<Todo, "est_minutes" | "share">): number {
  return todo.est_minutes ?? ((todo.share && unitMinutes(todo.share.value, todo.share.unit)) || DEFAULT_LENGTH);
}

type Source = { type: "block"; block: TimeBlock } | { type: "todo"; todo: Todo } | { type: "item"; item: CalendarItem };

export type DayEntry = Span & {
  key: string;
  title: string;
  done: boolean;
  /** The to-do it stands for, if any. */
  todoId: string | null;
  focus: boolean;
  source: Source;
};

/** Everything with a time that day, earliest first. A to-do with a block (Plan my day) shows once, as its block. */
export function dayEntries(blocks: readonly TimeBlock[], todos: readonly Todo[], items: readonly CalendarItem[]): DayEntry[] {
  const doneTodos = new Set(todos.filter((t) => t.done).map((t) => t.id));
  const blocked = new Set(blocks.map((b) => b.todo_id));
  const entries: DayEntry[] = blocks.map((block) => ({
    key: `block:${block.id}`,
    title: block.title,
    start: toMinutes(block.start_time),
    end: toMinutes(block.end_time),
    done: !!block.todo_id && doneTodos.has(block.todo_id),
    todoId: block.todo_id,
    focus: block.kind === "focus",
    source: { type: "block", block },
  }));
  for (const todo of todos) {
    if (!todo.time || blocked.has(todo.id)) continue;
    const start = toMinutes(todo.time);
    const end = Math.min(1440, start + todoLength(todo));
    entries.push({ key: `todo:${todo.id}`, title: todo.title, start, end, done: todo.done, todoId: todo.id, focus: false, source: { type: "todo", todo } });
  }
  for (const item of items) {
    if (!item.time || item.kind === "todo" || item.kind === "block") continue;
    const start = toMinutes(item.time);
    const until = item.end_time ? toMinutes(item.end_time) : 0;
    const end = until > start ? until : Math.min(1440, start + DEFAULT_LENGTH);
    entries.push({ key: `${item.kind}:${item.ref_id}`, title: item.title, start, end, done: !!item.done, todoId: null, focus: false, source: { type: "item", item } });
  }
  return entries.sort((a, b) => a.start - b.start || b.end - a.end || a.key.localeCompare(b.key));
}

/** Birthdays, bills, trips and other things with no time. To-dos without one stay in the to-do list. */
export function allDayItems(items: readonly CalendarItem[]): CalendarItem[] {
  return items.filter((i) => !i.time && i.kind !== "todo" && i.kind !== "block");
}

export type Lane = { lane: number; lanes: number };

/** Side-by-side columns for entries (sorted by start) that overlap as drawn. */
export function lanes(entries: readonly DayEntry[]): Map<string, Lane> {
  const out = new Map<string, Lane>();
  let group: DayEntry[] = [];
  let ends: number[] = []; // when each column of the group is free again
  const close = () => {
    for (const e of group) out.set(e.key, { lane: out.get(e.key)!.lane, lanes: ends.length });
    group = [];
    ends = [];
  };
  for (const entry of entries) {
    if (ends.length && ends.every((end) => end <= entry.start)) close();
    const free = ends.findIndex((end) => end <= entry.start);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = Math.max(entry.end, entry.start + MIN_DRAWN);
    group.push(entry);
    out.set(entry.key, { lane, lanes: 1 });
  }
  close();
  return out;
}

/** The first free stretch of `length` minutes today, on the quarter hour, between waking up and bedtime; null if the day is full. */
export function nextFree(busy: readonly Span[], now: number, length: number, wake: number, bed: number): number | null {
  const last = bed > wake ? bed : 1440; // a bedtime after midnight
  let start = Math.max(wake, Math.ceil((now + LEAD) / 15) * 15);
  for (const span of [...busy].sort((a, b) => a.start - b.start)) {
    if (span.end <= start) continue;
    if (span.start >= start + length) break;
    start = Math.ceil(span.end / 15) * 15;
  }
  return start + length <= last && start < 1440 ? start : null;
}
