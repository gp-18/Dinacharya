import type { CalendarItem } from "@/lib/api";
import { addDays, addMonths, type IsoDate, monthEnd, monthStart, weekStart } from "@/lib/format";

export type CalendarView = "month" | "week" | "day";
export type ItemKind = CalendarItem["kind"];

/** Every kind's label and chip colours (tokens only). Order = filter chip order. */
export const KINDS: Record<ItemKind, { label: string; chip: string; dot: string }> = {
  goal: { label: "Goals", chip: "bg-tint-lavender text-violet-ink", dot: "bg-violet" },
  todo: { label: "Tasks", chip: "bg-tint-sky text-blue-ink", dot: "bg-primary" },
  block: { label: "Time blocks", chip: "bg-surface-2 text-ink-2 border border-border", dot: "bg-muted" },
  event: { label: "Events", chip: "bg-tint-sky text-blue-ink", dot: "bg-sky" },
  birthday: { label: "Birthdays", chip: "bg-tint-peach text-danger", dot: "bg-coral" },
  anniversary: { label: "Anniversaries", chip: "bg-tint-peach text-danger", dot: "bg-coral" },
  bill: { label: "Bills", chip: "bg-tint-sand text-paper-accent", dot: "bg-amber" },
  trip: { label: "Trips", chip: "bg-tint-sage text-green-ink", dot: "bg-green" },
  review: { label: "Reviews", chip: "bg-tint-lavender text-violet-ink", dot: "bg-violet" },
  habit: { label: "Habits", chip: "bg-tint-sage text-green-ink", dot: "bg-green" },
  prep: { label: "Prep", chip: "bg-tint-sky text-blue-ink", dot: "bg-sky" },
  plant: { label: "Plants", chip: "bg-tint-sage text-green-ink", dot: "bg-green" },
};

export function days(start: IsoDate, count: number): IsoDate[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** Monday-first weeks covering the whole month (5 or 6 rows of 7). */
export function monthGrid(month: IsoDate): IsoDate[] {
  const first = weekStart(monthStart(month));
  const last = addDays(weekStart(monthEnd(month)), 6);
  return days(first, Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1);
}

/** The days a view shows around `anchor`. */
export function viewRange(view: CalendarView, anchor: IsoDate): { start: IsoDate; end: IsoDate } {
  if (view === "day") return { start: anchor, end: anchor };
  if (view === "week") return { start: weekStart(anchor), end: addDays(weekStart(anchor), 6) };
  const grid = monthGrid(anchor);
  return { start: grid[0], end: grid[grid.length - 1] };
}

/** The anchor one step back or forward. */
export function step(view: CalendarView, anchor: IsoDate, by: 1 | -1): IsoDate {
  if (view === "month") return addMonths(anchor, by);
  return addDays(anchor, by * (view === "week" ? 7 : 1));
}

export function byDate(items: CalendarItem[]): Map<IsoDate, CalendarItem[]> {
  const map = new Map<IsoDate, CalendarItem[]>();
  for (const item of items) map.set(item.date, [...(map.get(item.date) ?? []), item]);
  return map;
}

export function itemKey(item: CalendarItem): string {
  return `${item.kind}:${item.ref_id}:${item.date}`;
}
