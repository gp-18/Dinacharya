import { addDays, formatDay, formatMinutes, type IsoDate, parseDate } from "./format";

/** A week target after a − or + tap: whole numbers, never below zero. */
export function nudge(value: number, delta: number): number {
  return Math.max(0, Math.round(value + delta));
}

/** Turn an ISO weekday (1 = Mon … 7 = Sun) on or off, keeping the list sorted. */
export function toggleDay(daysOff: readonly number[], day: number): number[] {
  return daysOff.includes(day) ? daysOff.filter((d) => d !== day) : [...daysOff, day].sort((a, b) => a - b);
}

/** The 7 days of the week starting `start`, with ISO weekday numbers. */
export function weekDays(start: IsoDate): { iso: IsoDate; weekday: number; label: string; day: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(start, i);
    const date = parseDate(iso);
    return { iso, weekday: date.getUTCDay() || 7, day: date.getUTCDate(), label: date.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" }) };
  });
}

/** "18 h 20 m focused, of 27 h 30 m" (or just the focused time when nothing was planned). */
export function focusLine(done: number, planned: number): { value: string; note: string } {
  return { value: formatMinutes(done), note: planned ? `focused, of ${formatMinutes(planned)}` : "focused" };
}

/** "2 h more than the week before", or null when there's nothing to compare. */
export function versusBefore(now: number, before: number): string | null {
  if (!before) return null;
  const diff = now - before;
  if (Math.abs(diff) < 10) return "about the same as the week before";
  return `${formatMinutes(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the week before`;
}

/** Mood against the week before, in words. */
export function moodVersus(now: number | null, before: number | null): string | null {
  if (now == null || before == null) return null;
  if (Math.abs(now - before) < 0.3) return "like the week before";
  return now > before ? `up from ${before.toFixed(1)}` : `down from ${before.toFixed(1)}`;
}

/** Where a to-do slipped from: "Tue 15 Dec · moved 3 times". */
export function slipNote(todo: { date: IsoDate; times_moved: number }): string {
  const moved = todo.times_moved ? ` · moved ${todo.times_moved === 1 ? "once" : `${todo.times_moved} times`}` : "";
  return formatDay(todo.date) + moved;
}
