import { describe, expect, it } from "vitest";

import type { Goal, GoalRef } from "@/lib/api";

import { chainLabel, progressText, weeksText } from "./goals";

const TODAY = "2026-12-19";

const progress = (over: Partial<Goal["progress"]> = {}): Goal["progress"] => ({
  done: 0,
  total: null,
  percent: 0,
  weeks_done: 0,
  weeks_total: 0,
  weeks_empty: 0,
  from_weeks: 0,
  ...over,
});

function goal(id: string, over: Partial<Goal> = {}): Goal {
  return {
    id,
    title: id,
    period: "month",
    period_start: "2026-12-01",
    period_end: "2026-12-31",
    parent_id: null,
    progress_mode: "tasks",
    target_value: null,
    unit: null,
    manual_progress: 0,
    status: "active",
    color: null,
    progress: progress(),
    work_days: [0, 1, 2, 3, 4, 5, 6],
    steps: [],
    ...over,
  };
}

describe("progressText", () => {
  it("shows each progress mode its own way", () => {
    expect(progressText(goal("a", { progress_mode: "target", unit: "₹", progress: progress({ done: 6500, total: 10000, percent: 65 }) }))).toBe(
      "₹6,500 of ₹10,000",
    );
    expect(progressText(goal("e", { progress_mode: "target", unit: "problems", progress: progress({ done: 34, total: 60, percent: 56 }) }))).toBe(
      "34 of 60 problems",
    );
    expect(progressText(goal("b", { progress: progress({ done: 3, total: 5, percent: 60 }) }))).toBe("3 / 5");
    expect(progressText(goal("c", { progress_mode: "manual", progress: progress({ done: 62, total: null, percent: 62 }) }))).toBe("62%");
    expect(progressText(goal("d", { status: "done" }))).toBe("Done");
  });
});

describe("chainLabel", () => {
  const ref = (title: string, period: GoalRef["period"], period_start: string): GoalRef => ({ id: title, title, period, period_start });

  it("names the goal it's for, then the top goal", () => {
    expect(chainLabel([ref("Calendar", "week", "2026-12-13"), ref("Ship planner v1", "month", "2026-12-01")], TODAY)).toBe(
      "Calendar → Ship planner v1",
    );
    expect(chainLabel([ref("60 DSA problems", "month", "2026-12-01")], TODAY)).toBe("Month → 60 DSA problems");
    expect(chainLabel([], TODAY)).toBeNull();
  });
});

describe("weekly goals feeding a monthly goal", () => {
  it("explains the part they brought", () => {
    expect(weeksText(goal("m"))).toBeNull();
    expect(weeksText(goal("m", { progress: progress({ weeks_done: 1, weeks_total: 1 }) }))).toBe("1 of 1 weekly goal finished");
    expect(weeksText(goal("m", { progress: progress({ weeks_done: 1, weeks_total: 5, weeks_empty: 4 }) }))).toBe(
      "1 of 5 weekly goals finished, counting 4 weeks without one",
    );
    expect(weeksText(goal("m", { progress_mode: "target", unit: "h", progress: progress({ from_weeks: 10 }) }))).toBe(
      "Includes 10 h from finished weekly goals",
    );
  });
});
