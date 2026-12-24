/**
 * The Pomodoro timer as plain data (SPEC 7): it keeps the start and the planned end
 * and works out what's left from the clock, so a background tab or a locked phone
 * never drifts. Paused, it keeps the time left instead.
 */

export type Kind = "focus" | "short" | "long";

export type Timer = {
  kind: Kind;
  todoId: string | null;
  goalId: string | null;
  plannedMin: number;
  startedAt: number; // ms, when this session first started
  endsAt: number | null; // ms, while running
  leftMs: number | null; // while paused
};

export function start(kind: Kind, minutes: number, now: number, todoId: string | null = null, goalId: string | null = null): Timer {
  return { kind, todoId, goalId, plannedMin: minutes, startedAt: now, endsAt: now + minutes * 60_000, leftMs: null };
}

export function pause(t: Timer, now: number): Timer {
  return t.endsAt === null ? t : { ...t, endsAt: null, leftMs: Math.max(t.endsAt - now, 0) };
}

export function resume(t: Timer, now: number): Timer {
  return t.leftMs === null ? t : { ...t, endsAt: now + t.leftMs, leftMs: null };
}

export function remainingMs(t: Timer, now: number): number {
  if (t.leftMs !== null) return t.leftMs;
  return Math.max((t.endsAt ?? now) - now, 0);
}

export const running = (t: Timer | null) => t !== null && t.endsAt !== null;
export const finished = (t: Timer, now: number) => running(t) && remainingMs(t, now) === 0;

/** Minutes actually spent: the planned length minus what's left. */
export function spentMinutes(t: Timer, now: number): number {
  return Math.round((t.plannedMin * 60_000 - remainingMs(t, now)) / 60_000);
}

/** After a focus session: a long break every `every` sessions, else a short one. */
export function nextKind(kind: Kind, focusDoneToday: number, every: number): Kind {
  if (kind !== "focus") return "focus";
  return focusDoneToday > 0 && focusDoneToday % every === 0 ? "long" : "short";
}

/** What the phone says when the running session ends (pushed even if it's locked). */
export function alarmFor(t: Timer, after: Kind, breakMinutes: number): { title: string; body: string } {
  if (t.kind !== "focus") return { title: "Break over", body: "Ready for the next focus session?" };
  const rest = after === "long" ? `a ${breakMinutes}-minute long break` : `a ${breakMinutes}-minute break`;
  return { title: "Focus done ✓", body: `${t.plannedMin} minutes of focus. Time for ${rest}.` };
}

export function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const KEY = "dinacharya.pomodoro";

export function load(): Timer | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Timer) : null;
  } catch {
    return null;
  }
}

export function save(t: Timer | null) {
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the timer just won't survive a reload.
  }
}
