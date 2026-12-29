/** The Now card (top of Today): what's on right now, what's next, the top three, and what
 *  "Start focus" should open. Pure, so it's tested without a clock. */

import type { DayEntry } from "./day";

type TodoLike = { id: string; title: string; done: boolean; pinned: boolean };
type Slot = Pick<DayEntry, "title" | "start" | "end" | "todoId" | "focus" | "done">;

export type NowItem = { title: string; at: number; until?: number; todoId: string | null };
export type NowState = {
  current: NowItem | null; // what's on the timeline now
  next: NowItem | null; // the next thing with a time
  top: TodoLike[]; // today's top three (pinned)
  focusTodo: string | null; // what Start focus opens
};

export function nowState(todos: readonly TodoLike[], day: readonly Slot[], now: number): NowState {
  const timed = day.filter((e) => !e.done);
  const current = timed.filter((e) => e.start <= now && now < e.end).sort((a, b) => Number(b.focus) - Number(a.focus) || a.start - b.start)[0];
  const next = timed.filter((e) => e.start > now).sort((a, b) => a.start - b.start)[0];
  const top = todos.filter((t) => t.pinned).slice(0, 3);
  const open = todos.filter((t) => !t.done);
  const focusTodo =
    (current?.todoId && open.some((t) => t.id === current.todoId) ? current.todoId : null) ??
    top.find((t) => !t.done)?.id ??
    open[0]?.id ??
    null;
  return {
    current: current ? { title: current.title, at: current.start, until: current.end, todoId: current.todoId } : null,
    next: next ? { title: next.title, at: next.start, todoId: next.todoId } : null,
    top,
    focusTodo,
  };
}

/** "in 45 m", "in 2 h 10 m". */
export function inMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `in ${h ? `${h} h${m ? ` ${m} m` : ""}` : `${m} m`}`;
}
