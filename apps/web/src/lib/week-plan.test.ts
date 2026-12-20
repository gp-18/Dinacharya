import { describe, expect, it } from "vitest";

import { focusLine, nudge, toggleDay, weekDays } from "./week-plan";

describe("week plan", () => {
  it("nudges targets in whole steps and never below zero", () => {
    expect(nudge(3, 1)).toBe(4);
    expect(nudge(0, -1)).toBe(0);
    expect(nudge(2.6, -1)).toBe(2);
  });

  it("toggles days off and keeps them sorted", () => {
    expect(toggleDay([6], 3)).toEqual([3, 6]);
    expect(toggleDay([3, 6], 3)).toEqual([6]);
  });

  it("lists Monday to Sunday with ISO weekday numbers", () => {
    const days = weekDays("2026-12-21");
    expect(days.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(days[0]).toMatchObject({ iso: "2026-12-21", label: "Mon", day: 21 });
    expect(days[6].iso).toBe("2026-12-27");
  });

  it("describes focus time against the plan", () => {
    expect(focusLine(1100, 1650)).toEqual({ value: "18 h 20 m", note: "focused, of 27 h 30 m" });
    expect(focusLine(30, 0).note).toBe("focused");
  });
});
