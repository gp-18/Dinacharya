import type { Goal, MonthDay, MonthPlan, MonthWeek, PlannedTodo, Todo, TodoDay } from "@/lib/api";

import { addDays, formatAmount, formatNumber, formatRange, type IsoDate, isRupees, monthStart, parseDate } from "./format";

/** The Sunday a goal week starts on (the API's rule, `app/goals/periods.py`). */
export function goalWeekStart(iso: IsoDate): IsoDate {
  return addDays(iso, -parseDate(iso).getUTCDay());
}

/** The 1st of the month whose plan holds `iso`: the month with most of its week's days. */
export function planMonth(iso: IsoDate): IsoDate {
  return monthStart(addDays(goalWeekStart(iso), 3));
}

/** The first day a month's plan holds: its first week's Sunday. */
export function planStart(month: IsoDate): IsoDate {
  const sunday = goalWeekStart(month);
  return planMonth(sunday) === month ? sunday : addDays(sunday, 7);
}

/** What's open in the tree: the month itself, one of its weeks or one of its days. */
export type Selection = { at: "month" } | { at: "week"; date: IsoDate } | { at: "day"; date: IsoDate };

/** The week that is open for a selection, by its first day. */
export function openWeek(plan: MonthPlan, selection: Selection): MonthWeek | null {
  if (selection.at === "month") return null;
  return plan.weeks.find((w) => w.start <= selection.date && selection.date <= w.end) ?? null;
}

/** Where the tree opens: today when it's in this month and there are goals to work on, else the month. */
export function defaultSelection(plan: MonthPlan, today: IsoDate): Selection {
  const current = plan.start <= today && today <= plan.end;
  return current && monthGoals(plan).length ? { at: "day", date: today } : { at: "month" };
}

export function monthGoals(plan: MonthPlan): Goal[] {
  return plan.goals.filter((g) => g.period === "month" && g.status !== "dropped");
}

/** The weekly goals of the week starting `start`; with `parentId`, only the ones that feed that goal. */
export function weekGoals(plan: MonthPlan, start: IsoDate, parentId?: string): Goal[] {
  return plan.goals.filter(
    (g) => g.period === "week" && g.period_start === start && g.status !== "dropped" && (parentId === undefined || g.parent_id === parentId),
  );
}

/** Weekly goals that feed no goal of this month (made before the tree, or their month was deleted). */
export function looseWeekGoals(plan: MonthPlan, start: IsoDate): Goal[] {
  const months = new Set(monthGoals(plan).map((g) => g.id));
  return weekGoals(plan, start).filter((g) => !g.parent_id || !months.has(g.parent_id));
}

export const isFinished = (goal: Goal) => goal.status === "done" || goal.progress.percent >= 100;

/** How far a monthly goal is: "6 of 56 problems", "1 of 4 weeks" or "No weeks yet". */
export function monthProgress(goal: Goal): string {
  const { done, total, weeks_done, weeks_total } = goal.progress;
  if (goal.status === "done") return "Done";
  if (goal.progress_mode === "manual") return `${goal.progress.percent}%`;
  if (goal.progress_mode === "target") return amountOf(done, total ?? 0, goal.unit);
  if (weeks_total && weeks_total === total) return `${weeks_done} of ${weeks_total} weeks`;
  return total ? `${formatNumber(done)} of ${formatNumber(total)} parts` : "No weeks yet";
}

/** "6 of 14 problems", "₹500 of ₹2,000" */
export function amountOf(done: number, total: number, unit: string | null): string {
  return `${isRupees(unit) ? formatAmount(done, unit) : formatNumber(done)} of ${formatAmount(total, unit)}`;
}

export type WeekLine = { key: string; text: string; done: boolean };

/** What a week holds, for its box in the tree: number goals first, then its weekly goals. */
export function weekLines(plan: MonthPlan, week: MonthWeek): WeekLine[] {
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const amounts = week.amounts
    .filter((a) => a.target > 0 || a.done > 0)
    .map((a) => {
      const unit = goals.get(a.goal_id)?.unit ?? null;
      const done = a.target > 0 && a.done >= a.target;
      return { key: a.goal_id, done, text: a.done > 0 && a.target > 0 ? amountOf(a.done, a.target, unit) : formatAmount(a.target || a.done, unit) };
    });
  return [...amounts, ...weekGoals(plan, week.start).map((g) => ({ key: g.id, text: g.title, done: isFinished(g) }))];
}

/** The line under a day: "3 tasks · 1 picked", "2 of 3 done" or "Free". */
export function dayLine(day: MonthDay, today: IsoDate): { text: string; done: boolean } {
  const { offered, picked, done } = day;
  const all = offered + picked;
  if (picked > 0 && (done > 0 || day.date < today)) return { text: `${done} of ${all} done`, done: done === all };
  if (!all) return { text: day.date < today ? "Nothing" : "Free", done: false };
  const tasks = `${all} ${all === 1 ? "task" : "tasks"}`;
  return { text: picked ? `${tasks} · ${picked} picked` : tasks, done: false };
}

/** "this week", "next week", "last week" or "3–9 Jan". */
export function weekName(start: IsoDate, today: IsoDate): string {
  const now = goalWeekStart(today);
  if (start === now) return "this week";
  if (start === addDays(now, 7)) return "next week";
  if (start === addDays(now, -7)) return "last week";
  return formatRange(start, addDays(start, 6));
}

/** One thing a goal has for a day: offered (`work`) or already in the to-dos (`todo`). */
export type Row = { key: string; title: string; missed: boolean; work?: PlannedTodo; todo?: Todo };

/** A day's goal work by the goal it belongs to, in an order that doesn't change when something is picked. */
export function rowsByGoal(day: TodoDay, goals: readonly Goal[]): Map<string, Row[]> {
  const order = new Map(goals.flatMap((g) => g.steps.map((s, i) => [s.id, i + 1] as const)));
  const rows = new Map<string, Row[]>();
  const add = (goalId: string | undefined, row: Row) => {
    if (goalId) rows.set(goalId, [...(rows.get(goalId) ?? []), row]);
  };
  for (const work of day.planned) add(work.chain[0]?.id, { key: work.id, title: work.title, missed: work.dont_miss_twice, work });
  for (const todo of day.items) {
    if (todo.goal_id) add(todo.goal_id, { key: todo.work_id ?? todo.id, title: todo.title, missed: todo.dont_miss_twice, todo });
  }
  const rank = (r: Row) => (r.missed ? -1 : (order.get(r.key) ?? 0));
  for (const list of rows.values()) list.sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
  return rows;
}

export type OtherStep = { id: string; title: string; date: IsoDate | null };

/** Open steps that could be done on `day` instead: the goal's undated ones and the week's other days'. */
export function otherSteps(goal: Goal, day: IsoDate, week: { start: IsoDate; end: IsoDate }): OtherStep[] {
  return goal.steps
    .filter((s) => !s.done && s.planned_date !== day && (!s.planned_date || (week.start <= s.planned_date && s.planned_date <= week.end)))
    .map((s) => ({ id: s.id, title: s.title, date: s.planned_date }))
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
}
