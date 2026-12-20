import { addDays, formatMinutes, type IsoDate, parseDate } from "./format";

/** A week target after a − or + tap: whole numbers, never below zero. */
export function nudge(value: number, delta: number): number {
  return Math.max(0, Math.round(value + delta));
}

/** Turn an ISO weekday (1 = Mon … 7 = Sun) on or off, keeping the list sorted. */
export function toggleDay(daysOff: readonly number[], day: number): number[] {
  return daysOff.includes(day) ? daysOff.filter((d) => d !== day) : [...daysOff, day].sort((a, b) => a - b);
}

/** The 7 days of the week starting `start` (a Monday), with ISO weekday numbers. */
export function weekDays(start: IsoDate): { iso: IsoDate; weekday: number; label: string; day: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(start, i);
    const date = parseDate(iso);
    return { iso, weekday: i + 1, day: date.getUTCDate(), label: date.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" }) };
  });
}

/** "18 h 20 m focused, of 27 h 30 m" (or just the focused time when nothing was planned). */
export function focusLine(done: number, planned: number): { value: string; note: string } {
  return { value: formatMinutes(done), note: planned ? `focused, of ${formatMinutes(planned)}` : "focused" };
}
