import { describe, expect, it } from "vitest";

import type { Goal, MonthPlan, PlannedTodo, Todo } from "@/lib/api";

import { addDays } from "./format";
import {
  dayLine,
  defaultSelection,
  goalWeekStart,
  looseWeekGoals,
  monthProgress,
  openWeek,
  otherSteps,
  planMonth,
  planStart,
  rowsByGoal,
  weekLines,
  weekName,
} from "./goal-tree";

const progress = { done: 0, total: null, percent: 0, weeks_done: 0, weeks_total: 0, weeks_empty: 0, from_weeks: 0 };
const goal = (over: Partial<Goal>): Goal => ({
  id: "g",
  title: "Goal",
  period: "month",
  period_start: "2027-01-01",
  period_end: "2027-01-30",
  parent_id: null,
  progress_mode: "tasks",
  target_value: null,
  unit: null,
  manual_progress: 0,
  status: "active",
  color: null,
  work_days: [0, 1, 2, 3, 4, 5, 6],
  progress,
  steps: [],
  ...over,
});

const week = (start: string, over = {}) => ({
  start,
  end: addDays(start, 6),
  amounts: [],
  days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(start, i), offered: 0, picked: 0, done: 0 })),
  ...over,
});
const plan = (over: Partial<MonthPlan> = {}): MonthPlan => ({
  month: "2027-01-01",
  start: "2027-01-03",
  end: "2027-01-30",
  goals: [],
  weeks: ["2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24"].map((s) => week(s)),
  ...over,
});

describe("weeks", () => {
  it("start on Sunday and belong to the month with most of their days", () => {
    expect(goalWeekStart("2027-01-09")).toBe("2027-01-03");
    expect(goalWeekStart("2027-01-10")).toBe("2027-01-10");
    expect(planMonth("2027-01-02")).toBe("2026-12-01");
    expect(planMonth("2027-01-03")).toBe("2027-01-01");
    expect(planMonth("2027-01-31")).toBe("2027-02-01");
    expect([planStart("2027-01-01"), planStart("2027-02-01")]).toEqual(["2027-01-03", "2027-01-31"]);
  });

  it("are named from today", () => {
    expect(weekName("2027-01-03", "2027-01-09")).toBe("this week");
    expect(weekName("2027-01-10", "2027-01-09")).toBe("next week");
    expect(weekName("2026-12-27", "2027-01-09")).toBe("last week");
    expect(weekName("2027-01-24", "2027-01-09")).toBe("24–30 Jan");
  });
});

describe("what the tree opens on", () => {
  it("is today, moving on with the date", () => {
    const p = plan({ goals: [goal({})] });
    expect(defaultSelection(p, "2027-01-09")).toEqual({ at: "day", date: "2027-01-09" });
    expect(openWeek(p, defaultSelection(p, "2027-01-09"))?.start).toBe("2027-01-03");
    expect(openWeek(p, defaultSelection(p, "2027-01-10"))?.start).toBe("2027-01-10");
  });

  it("is the month without goals, or for another month", () => {
    expect(defaultSelection(plan(), "2027-01-09")).toEqual({ at: "month" });
    expect(defaultSelection(plan({ goals: [goal({})] }), "2026-12-30")).toEqual({ at: "month" });
    expect(openWeek(plan(), { at: "month" })).toBeNull();
  });
});

describe("the boxes", () => {
  it("say how far a month is", () => {
    expect(monthProgress(goal({}))).toBe("No weeks yet");
    expect(monthProgress(goal({ progress: { ...progress, done: 1, total: 4, weeks_done: 1, weeks_total: 4 } }))).toBe("1 of 4 weeks");
    expect(monthProgress(goal({ progress: { ...progress, done: 3, total: 9, weeks_done: 1, weeks_total: 4 } }))).toBe("3 of 9 parts");
    expect(monthProgress(goal({ progress_mode: "target", unit: "problems", progress: { ...progress, done: 6, total: 56 } }))).toBe("6 of 56 problems");
    expect(monthProgress(goal({ progress_mode: "manual", progress: { ...progress, percent: 40 } }))).toBe("40%");
    expect(monthProgress(goal({ status: "done" }))).toBe("Done");
  });

  it("list a week's amounts, then its goals", () => {
    const goals = [
      goal({ id: "dsa", unit: "problems", progress_mode: "target" }),
      goal({ id: "hld" }),
      goal({ id: "w", title: "Caching", period: "week", period_start: "2027-01-03", parent_id: "hld", status: "done" }),
      goal({ id: "x", title: "Dropped", period: "week", period_start: "2027-01-03", status: "dropped" }),
      goal({ id: "loose", title: "Old one", period: "week", period_start: "2027-01-03", parent_id: "gone" }),
    ];
    const first = week("2027-01-03", { amounts: [{ goal_id: "dsa", target: 14, done: 6 }] });
    const p = plan({ goals, weeks: [first, week("2027-01-10", { amounts: [{ goal_id: "dsa", target: 14, done: 0 }] })] });
    expect(weekLines(p, first).map((l) => [l.text, l.done])).toEqual([
      ["6 of 14 problems", false],
      ["Caching", true],
      ["Old one", false],
    ]);
    expect(weekLines(p, p.weeks[1]).map((l) => l.text)).toEqual(["14 problems"]);
    expect(looseWeekGoals(p, "2027-01-03").map((g) => g.id)).toEqual(["loose"]);
  });

  it("say how full a day is", () => {
    const day = (offered: number, picked: number, done: number, date = "2027-01-05") => dayLine({ date, offered, picked, done }, "2027-01-04").text;
    expect(day(0, 0, 0)).toBe("Free");
    expect(day(1, 0, 0)).toBe("1 task");
    expect(day(2, 1, 0)).toBe("3 tasks · 1 picked");
    expect(day(0, 2, 1)).toBe("1 of 2 done");
    expect(day(3, 1, 1)).toBe("1 of 4 done");
    expect(day(0, 2, 0, "2027-01-03")).toBe("0 of 2 done");
    expect(day(0, 0, 0, "2027-01-03")).toBe("Nothing");
    expect(dayLine({ date: "2027-01-04", offered: 0, picked: 2, done: 2 }, "2027-01-04").done).toBe(true);
  });
});

describe("a day's work", () => {
  const steps = [
    { id: "s1", title: "Video", planned_date: "2027-01-04", done: false },
    { id: "s2", title: "Notes", planned_date: "2027-01-04", done: false },
    { id: "s3", title: "URL shortener", planned_date: "2027-01-07", done: false },
    { id: "s4", title: "Someday", planned_date: null, done: false },
    { id: "s5", title: "Later", planned_date: "2027-01-12", done: false },
    { id: "s6", title: "Finished", planned_date: null, done: true },
  ];
  const caching = goal({ id: "w", period: "week", steps });
  const chain = [{ id: "w", title: "Caching", period: "week" as const, period_start: "2027-01-03" }];

  it("keeps its order when something is picked", () => {
    const offer = (id: string) => ({ kind: "step", id, title: id, share: null, chain, dont_miss_twice: false }) as PlannedTodo;
    const picked = { id: "t", title: "s1", work_id: "s1", goal_id: "w", dont_miss_twice: false } as Todo;
    const own = { id: "milk", title: "Milk", work_id: null, goal_id: null, dont_miss_twice: false } as Todo;
    const keys = (planned: PlannedTodo[], items: Todo[]) => rowsByGoal({ date: "2027-01-04", planned, items }, [caching]).get("w")?.map((r) => r.key);
    expect(keys([offer("s2"), offer("s1")], [])).toEqual(["s1", "s2"]);
    expect(keys([offer("s2")], [picked, own])).toEqual(["s1", "s2"]);
  });

  it("can take the week's other steps and undated ones", () => {
    const list = otherSteps(caching, "2027-01-04", { start: "2027-01-03", end: "2027-01-09" });
    expect(list.map((s) => s.id)).toEqual(["s4", "s3"]);
  });
});
