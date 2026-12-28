import { addDays, addMonths, formatTime, type IsoDate, monthEnd } from "@/lib/format";

export type Option = { value: string; label: string };

/** The next option a key moves to, or null when the key isn't a list key. */
export function moveIndex(key: string, index: number, count: number): number | null {
  if (!count) return null;
  if (key === "ArrowDown") return Math.min(index + 1, count - 1);
  if (key === "ArrowUp") return Math.max(index - 1, 0);
  if (key === "PageDown") return Math.min(index + 8, count - 1);
  if (key === "PageUp") return Math.max(index - 8, 0);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Type to jump: the first match from `from`, wrapping around. Repeating one letter steps through its matches. */
export function typeAhead(labels: string[], typed: string, from: number): number {
  const same = [...typed].every((c) => c === typed[0]);
  const query = (same ? typed[0] : typed).toLowerCase();
  const start = same ? from + 1 : from;
  for (let i = 0; i < labels.length; i++) {
    const at = (((start + i) % labels.length) + labels.length) % labels.length;
    if (labels[at].toLowerCase().startsWith(query)) return at;
  }
  return -1;
}

/** Options containing every typed word, e.g. "asia kol". */
export function filterOptions(options: Option[], query: string): Option[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter((o) => words.every((w) => o.label.toLowerCase().includes(w)));
}

export function clampDate(iso: IsoDate, min?: IsoDate, max?: IsoDate): IsoDate {
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}

/** The same day `months` away, or that month's last day when it is shorter. */
export function shiftMonth(iso: IsoDate, months: number): IsoDate {
  const first = addMonths(iso, months);
  const last = monthEnd(first);
  const same = `${first.slice(0, 8)}${iso.slice(8)}`;
  return same > last ? last : same;
}

/** The day a key moves to in the calendar, or null for other keys. */
export function moveDay(key: string, iso: IsoDate): IsoDate | null {
  if (key === "ArrowLeft") return addDays(iso, -1);
  if (key === "ArrowRight") return addDays(iso, 1);
  if (key === "ArrowUp") return addDays(iso, -7);
  if (key === "ArrowDown") return addDays(iso, 7);
  if (key === "PageUp") return shiftMonth(iso, -1);
  if (key === "PageDown") return shiftMonth(iso, 1);
  return null;
}

export type Clock = { hour: number; minute: number; pm: boolean };

/** "19:30" -> 7, 30, pm. Null when empty. */
export function parseClock(time: string): Clock | null {
  const [h, m] = time.split(":").map(Number);
  if (!time || Number.isNaN(h) || Number.isNaN(m)) return null;
  return { hour: h % 12 || 12, minute: m, pm: h >= 12 };
}

/** 7, 30, pm -> "19:30" */
export function toTime({ hour, minute, pm }: Clock): string {
  return `${String((hour % 12) + (pm ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Minutes on offer: every `step`, plus the current one if it falls between. */
export function minuteOptions(step: number, current?: number): number[] {
  const list = Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step);
  if (current !== undefined && !list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}

export const timeLabel = (time: string) => (parseClock(time) ? formatTime(time) : "");
