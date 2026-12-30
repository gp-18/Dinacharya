import { describe, expect, it } from "vitest";

import { cups, frequencyText, heatmap, hoursText, moodLabel, scheduledOn, yearInPixels } from "./wellbeing";

describe("habits", () => {
  it("describes frequencies", () => {
    const base = { weekdays: [] as number[], times_per_week: 3, target_count: 1, unit: null };
    expect(frequencyText({ ...base, frequency: "daily" })).toBe("Every day");
    expect(frequencyText({ ...base, frequency: "weekdays", weekdays: [1, 3, 5] })).toBe("Mon, Wed, Fri");
    expect(frequencyText({ ...base, frequency: "weekdays", weekdays: [6, 7] })).toBe("Sun, Sat");
    expect(frequencyText({ ...base, frequency: "weekdays", weekdays: [1, 2, 3, 4, 5] })).toBe("Weekdays");
    expect(frequencyText({ ...base, frequency: "weekly_count", target_count: 8, unit: "glasses" })).toBe("3 times a week · 8 glasses");
  });

  it("knows scheduled days", () => {
    const h = { frequency: "weekdays" as const, weekdays: [1, 3, 5], start_date: "2026-12-01" };
    expect(scheduledOn(h, "2026-12-18")).toBe(true); // Friday
    expect(scheduledOn(h, "2026-12-19")).toBe(false); // Saturday
    expect(scheduledOn(h, "2026-11-30")).toBe(false); // before it started
  });

  it("builds a 12-week heatmap ending this week", () => {
    const grid = heatmap([{ date: "2026-12-18", count: 2 }, { date: "2026-12-17", count: 1 }], ["2026-12-16"], 2, "2026-12-19", ["2026-12-15"]);
    expect(grid).toHaveLength(12);
    const week = grid[11];
    expect(week[0].date).toBe("2026-12-13");
    expect(week.map((c) => c.level)).toEqual([0, 0, 0, 0, 2, 3, 0]);
    expect(week[3].frozen).toBe(true);
    expect(week.map((c) => c.skipped)).toEqual([false, false, true, false, false, false, false]);
    expect(week[6]).toMatchObject({ date: "2026-12-19", future: false }); // today, the week's last day
  });
});

describe("journal and health", () => {
  it("lays out a year in pixels", () => {
    const grid = yearInPixels(2026, [{ date: "2026-02-03", mood: 4 }]);
    expect(grid[1][2]).toEqual({ date: "2026-02-03", mood: 4 });
    expect(grid[1][28]).toBeNull(); // 29 Feb 2026
    expect(grid[0][30]?.date).toBe("2026-01-31");
    expect(moodLabel(5)).toBe("Great");
  });

  it("draws cups and sleep", () => {
    expect(cups(3, 5)).toEqual([true, true, true, false, false]);
    expect(cups(6, 5)).toHaveLength(6);
    expect(hoursText(7.5)).toBe("7 h 30 m");
    expect(hoursText(null)).toBe("—");
  });
});
