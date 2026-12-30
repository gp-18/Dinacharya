/**
 * Dates travel as ISO calendar days ("2026-12-19"). They are handled as UTC
 * midnights so no local timezone can shift them by a day.
 */

export type IsoDate = string;
export type Period = "month" | "week" | "day";

const DAY_MS = 86_400_000;

export function parseDate(iso: IsoDate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  return toIsoDate(new Date(parseDate(iso).getTime() + days * DAY_MS));
}

/** Today's date in a timezone (the profile's), not the browser's. */
export function todayIn(timeZone?: string, now: Date = new Date()): IsoDate {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(now); // Unknown timezone name: use the browser's.
  }
}

export function monthStart(iso: IsoDate): IsoDate {
  return `${iso.slice(0, 7)}-01`;
}

export function monthEnd(iso: IsoDate): IsoDate {
  const d = parseDate(iso);
  return toIsoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** The first day of the month `months` away from `iso`'s month. */
export function addMonths(iso: IsoDate, months: number): IsoDate {
  const d = parseDate(iso);
  return toIsoDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
}

/** The Sunday on or before `iso`: weeks run Sunday to Saturday everywhere (the API's rule too). */
export function weekStart(iso: IsoDate): IsoDate {
  return addDays(iso, -parseDate(iso).getUTCDay());
}

/** The days of a week in order. The API numbers them ISO style, 1 = Monday to 7 = Sunday. */
export const WEEKDAYS = [
  { iso: 7, name: "Sunday", short: "Sun" },
  { iso: 1, name: "Monday", short: "Mon" },
  { iso: 2, name: "Tuesday", short: "Tue" },
  { iso: 3, name: "Wednesday", short: "Wed" },
  { iso: 4, name: "Thursday", short: "Thu" },
  { iso: 5, name: "Friday", short: "Fri" },
  { iso: 6, name: "Saturday", short: "Sat" },
] as const;

/** "Sun, Mon, Wed" for ISO weekday numbers in any order. */
export function weekdayList(days: readonly number[]): string {
  return WEEKDAYS.filter((d) => days.includes(d.iso))
    .map((d) => d.short)
    .join(", ");
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS);
}

const fmt = (iso: IsoDate, options: Intl.DateTimeFormatOptions) =>
  parseDate(iso).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });

/** "Sat 19 Dec" */
export function formatDay(iso: IsoDate): string {
  return fmt(iso, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}

/** "Saturday · 19 December 2026" */
export function formatLongDay(iso: IsoDate): string {
  return `${fmt(iso, { weekday: "long" })} · ${fmt(iso, { day: "numeric", month: "long", year: "numeric" })}`;
}

/** "3/01/2027" */
export function formatSlash(iso: IsoDate): string {
  const [y, m, d] = iso.split("-");
  return `${Number(d)}/${m}/${y}`;
}

/** "Saturday" */
export function formatWeekday(iso: IsoDate, weekday: "long" | "short" = "long"): string {
  return fmt(iso, { weekday });
}

/** "December 2026" */
export function formatMonth(iso: IsoDate): string {
  return fmt(iso, { month: "long", year: "numeric" });
}

/** "14–20 Dec", or "29 Dec – 4 Jan" across months. */
export function formatRange(start: IsoDate, end: IsoDate): string {
  if (start.slice(0, 7) === end.slice(0, 7)) return `${parseDate(start).getUTCDate()}–${fmt(end, { day: "numeric", month: "short" })}`;
  return `${fmt(start, { day: "numeric", month: "short" })} – ${fmt(end, { day: "numeric", month: "short" })}`;
}

/** The chip on a goal: "Month · December", "Week · 13–19 Dec", "Today" or "Sat 19 Dec". */
export function periodLabel(period: Period, start: IsoDate, today: IsoDate): string {
  if (period === "month") return `Month · ${fmt(start, { month: "long" })}`;
  if (period === "week") return `Week · ${formatRange(start, addDays(start, 6))}`;
  return start === today ? "Today" : formatDay(start);
}

/** The short level name in a goal chain: "Month", "13–19 Dec", "Today" or "Sat 19 Dec". */
export function levelLabel(period: Period, start: IsoDate, today: IsoDate): string {
  if (period === "month") return "Month";
  if (period === "week") return formatRange(start, addDays(start, 6));
  return start === today ? "Today" : formatDay(start);
}

/** 25 -> "25 m", 90 -> "1 h 30 m", 120 -> "2 h". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} m`;
  return m ? `${h} h ${m} m` : `${h} h`;
}

/** "19:30:00" -> "7:30 pm" */
export function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const RUPEE_UNITS = new Set(["₹", "rs", "inr", "rupee", "rupees"]);

export function formatNumber(value: number): string {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function isRupees(unit: string | null): boolean {
  return !!unit && RUPEE_UNITS.has(unit.toLowerCase());
}

/** A goal amount with its unit: "₹10,000", "40 h", "60 problems". */
export function formatAmount(value: number, unit: string | null): string {
  if (isRupees(unit)) return `₹${formatNumber(value)}`;
  return unit ? `${formatNumber(value)} ${unit}` : formatNumber(value);
}

/** The current hour in a timezone. */
export function hourIn(timeZone?: string, now: Date = new Date()): number {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
  } catch {
    return now.getHours();
  }
}

/** "09:00" → "08:50": when the reminder goes out. */
export function minutesBefore(hhmm: string, minutes = 10): string {
  const t = (((minutesOf(hhmm) - minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Moves a time by as much as another one moved: ("11:00", "10:00", "10:30") → "11:30". */
export function shiftTime(time: string, from: string, to: string): string {
  return minutesBefore(time, minutesOf(from) - minutesOf(to));
}

/** How long ago a moment was: "just now", "12 min ago", "3 h ago", "5 days ago". */
export function ago(at: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} days ago`;
}
