import type { Goal, GoalRef } from "@/lib/api";

import { formatAmount, formatNumber, type IsoDate, isRupees, levelLabel, type Period } from "./format";

export const PARENT_PERIOD: Record<Period, Period | null> = { month: null, week: "month", day: "week" };

export type TreeRow = { goal: Goal; depth: number };

/**
 * Goals in tree order: each goal followed by its children (month, then its
 * weeks, then their days). A goal whose parent isn't in the list starts its
 * own branch, so nothing is ever hidden.
 */
export function goalTree(goals: readonly Goal[]): TreeRow[] {
  const ids = new Set(goals.map((g) => g.id));
  const children = new Map<string, Goal[]>();
  for (const goal of goals) {
    if (goal.parent_id && ids.has(goal.parent_id)) {
      children.set(goal.parent_id, [...(children.get(goal.parent_id) ?? []), goal]);
    }
  }
  const rows: TreeRow[] = [];
  const visit = (goal: Goal, depth: number) => {
    rows.push({ goal, depth });
    for (const child of children.get(goal.id) ?? []) visit(child, depth + 1);
  };
  for (const goal of goals) if (!goal.parent_id || !ids.has(goal.parent_id)) visit(goal, 0);
  return rows;
}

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

/** The chip on a goal to-do: "Week 51 → Ship planner v1" (its level, then the top goal). */
export function chainLabel(chain: readonly GoalRef[], today: IsoDate): string | null {
  const [goal] = chain;
  if (!goal) return null;
  const root = chain[chain.length - 1];
  return `${levelLabel(goal.period, goal.period_start, today)} → ${root.title}`;
}

/** Goals that can be the parent of a goal of `period` starting on `start`. */
export function parentOptions(goals: readonly Goal[], period: Period, start: IsoDate, end: IsoDate, selfId?: string): Goal[] {
  const parentPeriod = PARENT_PERIOD[period];
  if (!parentPeriod) return [];
  return goals.filter((g) => g.period === parentPeriod && g.id !== selfId && g.period_start <= end && start <= g.period_end);
}
