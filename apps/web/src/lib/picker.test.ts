import { describe, expect, it } from "vitest";

import { clampDate, filterOptions, minuteOptions, moveDay, moveIndex, parseClock, shiftMonth, timeLabel, toTime, typeAhead } from "./picker";

describe("lists", () => {
  it("moves with the keys and stops at the ends", () => {
    expect(moveIndex("ArrowDown", 0, 3)).toBe(1);
    expect(moveIndex("ArrowDown", 2, 3)).toBe(2);
    expect(moveIndex("ArrowUp", 0, 3)).toBe(0);
    expect(moveIndex("End", 0, 3)).toBe(2);
    expect(moveIndex("a", 0, 3)).toBeNull();
    expect(moveIndex("ArrowDown", 0, 0)).toBeNull();
  });

  it("jumps to what is typed", () => {
    const labels = ["Open", "Upcoming", "Closed", "Listed", "Lapsed"];
    expect(typeAhead(labels, "c", 0)).toBe(2);
    expect(typeAhead(labels, "la", 0)).toBe(4);
    expect(typeAhead(labels, "z", 0)).toBe(-1);
  });

  it("steps through matches when one letter repeats", () => {
    const labels = ["Listed", "Open", "Lapsed"];
    expect(typeAhead(labels, "l", 0)).toBe(2);
    expect(typeAhead(labels, "ll", 2)).toBe(0);
  });

  it("filters by every word", () => {
    const options = ["Asia/Kolkata", "Asia/Tokyo", "Europe/Paris"].map((v) => ({ value: v, label: v }));
    expect(filterOptions(options, "asia kol").map((o) => o.value)).toEqual(["Asia/Kolkata"]);
    expect(filterOptions(options, " ")).toHaveLength(3);
  });
});

describe("dates", () => {
  it("keeps the day when a month is turned, or uses the last one", () => {
    expect(shiftMonth("2026-12-19", 1)).toBe("2027-01-19");
    expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftMonth("2026-03-31", -1)).toBe("2026-02-28");
  });

  it("moves by day and week", () => {
    expect(moveDay("ArrowRight", "2026-12-31")).toBe("2027-01-01");
    expect(moveDay("ArrowUp", "2026-12-05")).toBe("2026-11-28");
    expect(moveDay("Enter", "2026-12-05")).toBeNull();
  });

  it("stays between the first and last allowed day", () => {
    expect(clampDate("2026-12-01", "2026-12-10")).toBe("2026-12-10");
    expect(clampDate("2026-12-30", undefined, "2026-12-19")).toBe("2026-12-19");
    expect(clampDate("2026-12-15")).toBe("2026-12-15");
  });
});

describe("times", () => {
  it("round-trips noon, midnight and the evening", () => {
    for (const time of ["00:00", "00:45", "12:00", "12:30", "07:05", "19:30", "23:59"]) expect(toTime(parseClock(time)!)).toBe(time);
    expect(parseClock("00:05")).toEqual({ hour: 12, minute: 5, pm: false });
    expect(parseClock("")).toBeNull();
    expect(timeLabel("")).toBe("");
    expect(timeLabel("19:30")).toBe("7:30 pm");
  });

  it("offers the steps and an odd current minute", () => {
    expect(minuteOptions(15)).toEqual([0, 15, 30, 45]);
    expect(minuteOptions(15, 42)).toEqual([0, 15, 30, 42, 45]);
    expect(minuteOptions(1)).toHaveLength(60);
  });
});
