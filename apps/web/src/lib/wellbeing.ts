/** Pure helpers for Habits, Journal and Health. */

import type { Habit } from "@/lib/api";
import { addDays, type IsoDate, parseDate, weekStart } from "@/lib/format";

export const MOODS = [
  { value: 1, label: "Low", bg: "bg-mood-1" },
  { value: 2, label: "Meh", bg: "bg-mood-2" },
  { value: 3, label: "Okay", bg: "bg-mood-3" },
  { value: 4, label: "Good", bg: "bg-mood-4" },
  { value: 5, label: "Great", bg: "bg-mood-5" },
] as const;

export const moodLabel = (mood: number | null | undefined) => MOODS.find((m) => m.value === mood)?.label ?? null;
export const moodBg = (mood: number | null | undefined) => MOODS.find((m) => m.value === mood)?.bg ?? "bg-surface-2";

export const HABIT_COLORS = {
  violet: { bg: "bg-violet", soft: "bg-tint-lavender", text: "text-violet" },
  sky: { bg: "bg-sky", soft: "bg-tint-sky", text: "text-sky" },
  green: { bg: "bg-green", soft: "bg-tint-sage", text: "text-green" },
  amber: { bg: "bg-amber", soft: "bg-tint-sand", text: "text-amber" },
  coral: { bg: "bg-coral", soft: "bg-tint-peach", text: "text-coral" },
  blue: { bg: "bg-primary", soft: "bg-tint-sky", text: "text-primary" },
} as const;

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Every day", "Mon, Wed, Fri", "3 times a week", plus a count target. */
export function frequencyText(h: Pick<Habit, "frequency" | "weekdays" | "times_per_week" | "target_count" | "unit">): string {
  const base =
    h.frequency === "weekdays"
      ? h.weekdays.length === 5 && !h.weekdays.includes(6) && !h.weekdays.includes(7)
        ? "Weekdays"
        : h.weekdays.map((d) => DAY_NAMES[d - 1]).join(", ")
      : h.frequency === "weekly_count"
        ? `${h.times_per_week} times a week`
        : "Every day";
  return h.target_count > 1 ? `${base} · ${h.target_count}${h.unit ? ` ${h.unit}` : ""}` : base;
}

/** Whether a habit asks for a check-in on this day (weekly_count: any day can count). */
export function scheduledOn(h: Pick<Habit, "frequency" | "weekdays" | "start_date">, iso: IsoDate): boolean {
  if (iso < h.start_date) return false;
  if (h.frequency !== "weekdays") return true;
  const iso1to7 = ((parseDate(iso).getUTCDay() + 6) % 7) + 1;
  return h.weekdays.includes(iso1to7);
}

export type HeatCell = { date: IsoDate; level: 0 | 1 | 2 | 3; future: boolean; frozen: boolean; skipped: boolean };

/** 12 week columns (Monday first) ending this week; level 3 = target met. */
export function heatmap(
  days: { date: IsoDate; count: number }[],
  frozen: IsoDate[],
  target: number,
  today: IsoDate,
  skipped: IsoDate[] = [],
): HeatCell[][] {
  const counts = new Map(days.map((d) => [d.date, d.count]));
  const frozenSet = new Set(frozen);
  const skippedSet = new Set(skipped);
  const first = addDays(weekStart(today), -77);
  return Array.from({ length: 12 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(first, w * 7 + d);
      const count = counts.get(date) ?? 0;
      const ratio = count / Math.max(target, 1);
      const level = (ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : ratio > 0 ? 1 : 0) as HeatCell["level"];
      return { date, level, future: date > today, frozen: frozenSet.has(date), skipped: skippedSet.has(date) };
    }),
  );
}

/** 12 rows of 31 cells; days that don't exist in a month are null. */
export function yearInPixels(year: number, moods: { date: IsoDate; mood: number | null }[]): ({ date: IsoDate; mood: number | null } | null)[][] {
  const byDate = new Map(moods.map((m) => [m.date, m.mood]));
  return Array.from({ length: 12 }, (_, m) =>
    Array.from({ length: 31 }, (_, d) => {
      const date = new Date(Date.UTC(year, m, d + 1));
      if (date.getUTCMonth() !== m) return null;
      const iso = date.toISOString().slice(0, 10);
      return { date: iso, mood: byDate.get(iso) ?? null };
    }),
  );
}

/** Glasses as a row of cups: true = drunk. At least the target, more if over. */
export function cups(water: number, target: number): boolean[] {
  return Array.from({ length: Math.max(target, water) }, (_, i) => i < water);
}

export function hoursText(hours: number | null): string {
  if (hours === null) return "—";
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m ? `${h} h ${m} m` : `${h} h`;
}
