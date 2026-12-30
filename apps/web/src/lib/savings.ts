/** Small pure helpers for the Savings page (SPEC 3.16). The API owns the ladder maths. */

import type { SavingsChallenge, SavingsWeek } from "@/lib/api";
import { formatDay, type IsoDate } from "@/lib/format";

export const WEEKS = 52;

/** The challenge as the start card describes it before it exists (the API holds the real ladder). */
export const PLAN = { title: "A lakh in a year", start: 75, goal: 100_000, last: 3_770 } as const;

export type Tone = "green" | "amber" | "coral" | "muted";

/** The one-line status, e.g. "On track" or "3 weeks to catch up". */
export function standing(c: SavingsChallenge, today: IsoDate): { tone: Tone; label: string } {
  if (c.weeks_saved === WEEKS) return { tone: "green", label: "Completed" };
  if (c.current_week === null) {
    return today < c.start_date
      ? { tone: "muted", label: `Starts ${formatDay(c.start_date)}` }
      : { tone: "muted", label: `Ended · ${c.weeks_saved} of ${WEEKS} saved` };
  }
  if (c.weeks_owed === 0) return { tone: "green", label: "On track" };
  if (c.weeks_owed === 1) return { tone: "amber", label: "This week is open" };
  return { tone: "coral", label: `${c.weeks_owed} weeks to catch up` };
}

export type CellState = "saved" | "now" | "open";

export function cellState(week: SavingsWeek, currentWeek: number | null): CellState {
  if (week.saved_on) return "saved";
  return week.week === currentWeek ? "now" : "open";
}

/** "27 Dec": the Saturday a week's money is due by. */
export function dueShort(week: SavingsWeek): string {
  return formatDay(week.due_on).slice(4);
}

/**
 * A tick or untick applied before the server answers, so a tap feels instant.
 * Only the box and the totals change; the server's reply fills in the rest.
 */
export function withTick(c: SavingsChallenge, week: number, saved: boolean, today: IsoDate): SavingsChallenge {
  const target = c.weeks.find((w) => w.week === week);
  if (!target || !!target.saved_on === saved) return c;
  const sign = saved ? 1 : -1;
  return {
    ...c,
    saved: c.saved + sign * target.amount,
    weeks_saved: c.weeks_saved + sign,
    weeks: c.weeks.map((w) => (w.week === week ? { ...w, saved_on: saved ? today : null } : w)),
  };
}
