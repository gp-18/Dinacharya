import { describe, expect, it } from "vitest";

import { focusLine, moodVersus, nudge, slipNote, toggleDay, versusBefore, weekDays } from "./week-plan";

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

  it("lists Sunday to Saturday with ISO weekday numbers", () => {
    const days = weekDays("2026-12-20");
    expect(days.map((d) => d.weekday)).toEqual([7, 1, 2, 3, 4, 5, 6]);
    expect(days[0]).toMatchObject({ iso: "2026-12-20", label: "Sun", day: 20 });
    expect(days[6].iso).toBe("2026-12-26");
  });

  it("describes focus time against the plan", () => {
    expect(focusLine(1100, 1650)).toEqual({ value: "18 h 20 m", note: "focused, of 27 h 30 m" });
    expect(focusLine(30, 0).note).toBe("focused");
  });

  it("compares with the week before only when there is one", () => {
    expect(versusBefore(300, 0)).toBeNull();
    expect(versusBefore(305, 300)).toBe("about the same as the week before");
    expect(versusBefore(420, 300)).toBe("2 h more than the week before");
    expect(moodVersus(4, null)).toBeNull();
    expect(moodVersus(4, 3.2)).toBe("up from 3.2");
    expect(moodVersus(4, 4.1)).toBe("like the week before");
  });

  it("says how often a to-do was put off", () => {
    expect(slipNote({ date: "2026-12-15", times_moved: 0 })).toBe("Tue 15 Dec");
    expect(slipNote({ date: "2026-12-15", times_moved: 1 })).toBe("Tue 15 Dec · moved once");
    expect(slipNote({ date: "2026-12-15", times_moved: 3 })).toBe("Tue 15 Dec · moved 3 times");
  });
});
