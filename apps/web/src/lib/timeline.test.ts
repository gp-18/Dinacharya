import { describe, expect, it } from "vitest";

import { busyByHour, freeGaps, moveSpan, plannedMinutes, resizeSpan, toMinutes, toTime, visibleHours } from "./timeline";

const nine = { start: toMinutes("09:00"), end: toMinutes("10:30") };

describe("timeline", () => {
  it("converts times", () => {
    expect(toMinutes("19:30:00")).toBe(1170);
    expect(toTime(545)).toBe("09:05");
  });

  it("moves and resizes on a 15-minute grid inside the day", () => {
    expect(moveSpan(nine, 22)).toEqual({ start: 555, end: 645 });
    expect(moveSpan(nine, -10_000)).toEqual({ start: 0, end: 90 });
    expect(moveSpan(nine, 10_000)).toEqual({ start: 1350, end: 1440 });
    expect(resizeSpan(nine, 31)).toEqual({ start: 540, end: 660 });
    expect(resizeSpan(nine, -500)).toEqual({ start: 540, end: 555 });
  });

  it("widens the visible hours to fit early or late blocks", () => {
    expect(visibleHours([nine])).toEqual([7, 22]);
    expect(visibleHours([{ start: 330, end: 360 }, { start: 1380, end: 1440 }])).toEqual([5, 24]);
  });

  it("finds busy minutes, free gaps and the planned total", () => {
    const lunch = { start: toMinutes("13:00"), end: toMinutes("14:00") };
    expect(busyByHour([nine, lunch], 9, 14)).toEqual([60, 30, 0, 0, 60]);
    expect(freeGaps([nine, lunch], 7, 22)).toEqual([
      { start: 420, end: 540 },
      { start: 630, end: 780 },
      { start: 840, end: 1320 },
    ]);
    expect(plannedMinutes([nine, lunch])).toBe(150);
  });
});
