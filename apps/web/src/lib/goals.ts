import type { Goal, GoalRef } from "@/lib/api";

import { formatAmount, formatNumber, type IsoDate, isRupees, levelLabel } from "./format";

/** "34 of 60 problems", "₹6,500 of ₹10,000", "3 / 5" or "62%". */
export function progressText(goal: Goal): string {
  const { done, total, percent } = goal.progress;
  if (goal.status === "done") return "Done";
  if (goal.progress_mode === "target" && total !== null) {
    const doneText = isRupees(goal.unit) ? formatAmount(done, goal.unit) : formatNumber(done);
    return `${doneText} of ${formatAmount(total, goal.unit)}`;
  }
  if (goal.progress_mode === "tasks" && total) return `${done} / ${total}`;
  return `${Math.round(percent)}%`;
}

/** The chip on a goal to-do: "Calendar → Ship planner v1", or "Month → 60 problems" straight from the top goal. */
export function chainLabel(chain: readonly GoalRef[], today: IsoDate): string | null {
  const [goal] = chain;
  if (!goal) return null;
  const root = chain[chain.length - 1];
  return `${root === goal ? levelLabel(goal.period, goal.period_start, today) : goal.title} → ${root.title}`;
}

const HOURS = ["h", "hr", "hrs", "hour", "hours"];
const MINUTES = ["m", "min", "mins", "minute", "minutes"];

/** "1.5 h" is 90; null for units that aren't time. */
export function unitMinutes(value: number, unit: string | null): number | null {
  const u = (unit ?? "").trim().toLowerCase();
  if (HOURS.includes(u)) return Math.round(value * 60);
  return MINUTES.includes(u) ? Math.round(value) : null;
}

/** The part of a monthly goal's progress that its weekly goals brought, or null. */
export function weeksText(goal: Goal): string | null {
  const { weeks_done, weeks_total, weeks_empty, from_weeks } = goal.progress;
  if (weeks_total) {
    const text = `${weeks_done} of ${weeks_total} weekly ${weeks_total === 1 ? "goal" : "goals"} finished`;
    return weeks_empty ? `${text}, counting ${weeks_empty} ${weeks_empty === 1 ? "week" : "weeks"} without one` : text;
  }
  return from_weeks ? `Includes ${formatAmount(from_weeks, goal.unit)} from finished weekly goals` : null;
}
