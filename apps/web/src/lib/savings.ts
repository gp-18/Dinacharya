/** Small pure helpers for the Savings page (SPEC 3.16). The API owns the ladder maths. */

import type { SavingsChallenge, SavingsWeek } from "@/lib/api";
import { formatDay, type IsoDate } from "@/lib/format";
import { rupees } from "@/lib/money";

export const WEEKS = 52;
const UNIT = 5;
const MAX = 10_000_000;

export type Preset = { title: string; start: number; goal: number; blurb: string };

/** The two charts people share: ₹100 more each week, and ₹75 up to a lakh. */
export const PRESETS: readonly Preset[] = [
  { title: "₹100 ladder", start: 100, goal: 137_800, blurb: "₹100 in week 1, ₹100 more every week" },
  { title: "A lakh in a year", start: 75, goal: 100_000, blurb: "Start with ₹75, finish with ₹1,00,000" },
];

/** What week 52 asks for, to the nearest ₹5 (a ladder's last step is 2 × average − first). */
export function lastWeekAmount(start: number, goal: number): number {
  return Math.round((2 * goal) / WEEKS / UNIT - start / UNIT) * UNIT;
}

/** Why a start and goal can't make a ladder, in words; null when they can. Mirrors the API. */
export function ladderProblem(start: number, goal: number): string | null {
  if (!Number.isInteger(start) || start < UNIT) return `Week 1 needs at least ₹${UNIT}`;
  if (!Number.isInteger(goal) || goal > MAX) return `Keep the goal under ${rupees(MAX)}`;
  if (start % UNIT || goal % UNIT) return `Use multiples of ₹${UNIT}`;
  if (goal < WEEKS * start) return `The goal needs to be at least ${rupees(WEEKS * start)} (52 × week 1)`;
  return null;
}

export type Tone = "green" | "amber" | "coral" | "muted";

/** The one-line status on a challenge, e.g. "On track" or "3 weeks to catch up". */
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
