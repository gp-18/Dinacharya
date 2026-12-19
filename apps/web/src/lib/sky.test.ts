import { describe, expect, it } from "vitest";

import { clock, dayProgress, daylightText, dialPoint, minutesOf, nightProgress, nowMinutes, phaseAt, skyPosition } from "./sky";

const RISE = minutesOf("07:16");
const SET = minutesOf("17:59");

describe("sky", () => {
  it("picks the scene for the time of day", () => {
    expect(phaseAt(minutesOf("07:30"), RISE, SET)).toBe("sunrise");
    expect(phaseAt(minutesOf("13:21"), RISE, SET)).toBe("day");
    expect(phaseAt(minutesOf("18:30"), RISE, SET)).toBe("sunset");
    expect(phaseAt(minutesOf("22:00"), RISE, SET)).toBe("night");
    expect(phaseAt(minutesOf("04:00"), RISE, SET)).toBe("night");
    expect(phaseAt(minutesOf("12:00"), null, null)).toBe("day");
  });

  it("puts the sun on an arc and the dial along its half circle", () => {
    expect(dayProgress(RISE, RISE, SET)).toBe(0);
    expect(dayProgress(SET + 30, RISE, SET)).toBe(1);
    expect(skyPosition(0.5).y).toBeLessThan(skyPosition(0).y);
    expect(dialPoint(0).x).toBeCloseTo(14);
    expect(dialPoint(0).y).toBeCloseTo(92);
    expect(dialPoint(1).x).toBeCloseTo(174);
    expect(nightProgress(SET, RISE, SET)).toBe(0);
    expect(nightProgress(RISE, RISE, SET)).toBeCloseTo(1);
  });

  it("says how much daylight is left", () => {
    expect(daylightText(minutesOf("13:20"), RISE, SET)).toBe("4 h 39 m of daylight left");
    expect(daylightText(minutesOf("06:46"), RISE, SET)).toBe("30 m until sunrise");
    expect(daylightText(minutesOf("19:00"), RISE, SET)).toBe("The sun set 1 h 1 m ago");
    expect(clock(minutesOf("09:05"))).toBe("09:05");
  });

  it("reads the time in the profile's timezone", () => {
    expect(nowMinutes("Asia/Kolkata", new Date("2026-12-19T07:51:00Z"))).toBe(minutesOf("13:21"));
  });
});
