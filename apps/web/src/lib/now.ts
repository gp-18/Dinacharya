/** The Now card (top of Today): what's on right now, what's next, the top three, and what
 *  "Start focus" should open. Pure, so it's tested without a clock. */

import { minutesOf } from "./sky";

type TodoLike = { id: string; title: string; time?: string | null; done: boolean; pinned: boolean };
type BlockLike = { title: string; start_time: string; end_time: string; kind: string; todo_id?: string | null };

export type NowItem = { title: string; at: number; until?: number; todoId: string | null };
export type NowState = {
  current: NowItem | null; // a block happening now
  next: NowItem | null; // the next timed to-do or block
  top: TodoLike[]; // today's top three (pinned)
  focusTodo: string | null; // what Start focus opens
};

export function nowState(todos: readonly TodoLike[], blocks: readonly BlockLike[], now: number): NowState {
  const current =
    blocks
      .filter((b) => minutesOf(b.start_time) <= now && now < minutesOf(b.end_time))
      .map((b) => ({ title: b.title, at: minutesOf(b.start_time), until: minutesOf(b.end_time), todoId: b.todo_id ?? null, focus: b.kind === "focus" }))
      .sort((a, b) => Number(b.focus) - Number(a.focus) || a.at - b.at)[0] ?? null;
  const upcoming: NowItem[] = [
    ...todos.filter((t) => !t.done && t.time && minutesOf(t.time) > now).map((t) => ({ title: t.title, at: minutesOf(t.time!), todoId: t.id })),
    ...blocks.filter((b) => minutesOf(b.start_time) > now).map((b) => ({ title: b.title, at: minutesOf(b.start_time), todoId: b.todo_id ?? null })),
  ].sort((a, b) => a.at - b.at);
  const top = todos.filter((t) => t.pinned).slice(0, 3);
  const open = todos.filter((t) => !t.done);
  const focusTodo =
    (current?.todoId && open.some((t) => t.id === current.todoId) ? current.todoId : null) ??
    top.find((t) => !t.done)?.id ??
    open[0]?.id ??
    null;
  return {
    current: current && { title: current.title, at: current.at, until: current.until, todoId: current.todoId },
    next: upcoming[0] ?? null,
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
