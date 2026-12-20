import { addDays, daysBetween, formatDay, type IsoDate, parseDate, weekStart } from "@/lib/format";

export type LearnCell = { date: IsoDate; minutes: number; level: 0 | 1 | 2 | 3 | 4 } | null;

/** 0 none, then under 30 min, under 1 h, under 2 h, 2 h or more. */
export function learnLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes < 30) return 1;
  if (minutes < 60) return 2;
  if (minutes < 120) return 3;
  return 4;
}

/** The 84-day heatmap as Monday-first week columns; days outside the range are null. */
export function learnColumns(days: { date: IsoDate; minutes: number }[]): LearnCell[][] {
  if (days.length === 0) return [];
  const byDate = new Map(days.map((d) => [d.date, d.minutes]));
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const start = weekStart(first);
  const weeks = Math.floor(daysBetween(start, last) / 7) + 1;
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      if (date < first || date > last) return null;
      const minutes = byDate.get(date) ?? 0;
      return { date, minutes, level: learnLevel(minutes) };
    }),
  );
}

/** 25 -> "25 min", 90 -> "1.5 h", 840 -> "14 h". */
export function hoursText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return `${h < 10 ? Math.round(h * 10) / 10 : Math.round(h)} h`;
}

/** "Today", "Yesterday", a weekday within the last week ("Fri"), else "12 Dec". */
export function shortDay(iso: IsoDate, today: IsoDate): string {
  const ago = daysBetween(iso, today);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago > 1 && ago < 7) return parseDate(iso).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" });
  return formatDay(iso).split(" ").slice(1).join(" ");
}

/** "around 6 Jan" */
export function finishText(iso: IsoDate | null): string | null {
  return iso ? `around ${formatDay(iso).split(" ").slice(1).join(" ")}` : null;
}
