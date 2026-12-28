/** Repeat rules and reminder offsets for the event dialog (SPEC 3.3). Pure, so it's tested. */

import { daysBetween } from "./format";

export type Freq = "none" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Ends = { kind: "never" } | { kind: "on"; date: string } | { kind: "after"; count: number };
export type Repeat = { freq: Freq; interval: number; ends: Ends };

export const FREQ_LABEL: Record<Freq, string> = {
  none: "Doesn't repeat",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
  YEARLY: "Every year",
};

const UNIT: Record<Exclude<Freq, "none">, string> = { DAILY: "days", WEEKLY: "weeks", MONTHLY: "months", YEARLY: "years" };

/** Reminder choices, in minutes before (timed) or before 9 am on the day (all-day). */
export const OFFSETS_TIMED = [0, 10, 30, 60, 1440] as const;
export const OFFSETS_ALL_DAY = [0, 1440, 2880, 10080] as const;

export function offsetLabel(minutes: number, allDay: boolean): string {
  if (minutes === 0) return allDay ? "On the day" : "At the time";
  if (minutes % 10080 === 0) return plural(minutes / 10080, "week");
  if (minutes % 1440 === 0) return plural(minutes / 1440, "day");
  if (minutes % 60 === 0) return plural(minutes / 60, "hour");
  return `${minutes} min before`;
}

function plural(n: number, unit: string) {
  return `${n} ${unit}${n === 1 ? "" : "s"} before`;
}

export function buildRrule({ freq, interval, ends }: Repeat): string | null {
  if (freq === "none") return null;
  const parts = [`FREQ=${freq}`];
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (ends.kind === "on") parts.push(`UNTIL=${ends.date.replaceAll("-", "")}`);
  if (ends.kind === "after") parts.push(`COUNT=${ends.count}`);
  return parts.join(";");
}

/** Reads back what buildRrule writes; anything else shows as "Every <freq>" with no end. */
export function parseRrule(rule: string | null | undefined): Repeat {
  const none: Repeat = { freq: "none", interval: 1, ends: { kind: "never" } };
  if (!rule) return none;
  const map = new Map(
    rule
      .replace(/^RRULE:/i, "")
      .split(";")
      .map((p) => p.split("=") as [string, string]),
  );
  const freq = map.get("FREQ")?.toUpperCase();
  if (!freq || !(freq in UNIT)) return none;
  const until = map.get("UNTIL");
  const count = Number(map.get("COUNT"));
  const ends: Ends = until
    ? { kind: "on", date: `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` }
    : count > 0
      ? { kind: "after", count }
      : { kind: "never" };
  return { freq: freq as Freq, interval: Math.max(1, Number(map.get("INTERVAL")) || 1), ends };
}

/** Ends the next day, within 24 hours (10 pm to 6 am): its end time says it all. */
export function isOvernight(e: { start_date: string; time: string | null; end_date: string | null; end_time: string | null }): boolean {
  return !!(e.end_date && e.time && e.end_time) && daysBetween(e.start_date, e.end_date) === 1 && e.end_time <= e.time;
}

/**
 * The rule to save: the event's own one until someone changes the repeat here. A rule from
 * Google can say more than these fields show (Mon, Wed and Fri), and must survive an edit.
 */
export function ruleToSave(original: string | null | undefined, repeat: Repeat): string | null {
  const untouched = buildRrule(repeat) === buildRrule(parseRrule(original));
  return untouched && original ? original : buildRrule(repeat);
}

/** What a rule says beyond "every N weeks until X", or null. */
export function repeatExtra(rule: string | null | undefined): string | null {
  const days = /BYDAY=([^;]+)/i.exec(rule ?? "")?.[1].toUpperCase().split(",");
  if (days?.every((d) => d in WEEKDAY)) return `On ${days.map((d) => WEEKDAY[d]).join(", ")}`;
  return /;BY(?!DAY)[A-Z]+=|BYDAY=/i.test(rule ?? "") ? "On the days set in Google Calendar" : null;
}

const WEEKDAY: Record<string, string> = { MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun" };

export function repeatText(repeat: Repeat): string {
  if (repeat.freq === "none") return FREQ_LABEL.none;
  const every = repeat.interval > 1 ? `Every ${repeat.interval} ${UNIT[repeat.freq]}` : FREQ_LABEL[repeat.freq];
  if (repeat.ends.kind === "on") return `${every} until ${repeat.ends.date}`;
  if (repeat.ends.kind === "after") return `${every}, ${repeat.ends.count} times`;
  return every;
}
