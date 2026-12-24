import { describe, expect, it } from "vitest";

import { clock, dayProgress, daylightShort, daylightText, greetingAt, minutesOf, nightProgress, nowMinutes, phaseAt, arcLift } from "./sky";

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

  it("lifts the sun along its arc", () => {
    expect(dayProgress(RISE, RISE, SET)).toBe(0);
    expect(dayProgress(SET + 30, RISE, SET)).toBe(1);
    expect(arcLift(0)).toBeCloseTo(0);
    expect(arcLift(0.5)).toBeCloseTo(1);
    expect(arcLift(1)).toBeCloseTo(0);
    expect(arcLift(2)).toBeCloseTo(0);
    expect(nightProgress(SET, RISE, SET)).toBe(0);
    expect(nightProgress(RISE, RISE, SET)).toBeCloseTo(1);
  });

  it("says how much daylight is left", () => {
    expect(daylightText(minutesOf("13:20"), RISE, SET)).toBe("4 h 39 m of daylight left");
    expect(daylightText(minutesOf("06:46"), RISE, SET)).toBe("30 m until sunrise");
    expect(daylightText(minutesOf("19:00"), RISE, SET)).toBe("The sun set 1 h 1 m ago");
    expect(daylightShort(minutesOf("16:08"), RISE, SET)).toEqual({ next: "sunset", text: "1 h 51 m of light" });
    expect(daylightShort(minutesOf("06:46"), RISE, SET)).toEqual({ next: "sunrise", text: "Sunrise in 30 m" });
    expect(daylightShort(minutesOf("19:00"), RISE, SET)).toEqual({ next: "sunset", text: "Set 1 h 1 m ago" });
    expect(daylightShort(0, null, null)).toBeNull();
    expect(clock(minutesOf("09:05"))).toBe("09:05");
  });

  it("reads the time in the profile's timezone", () => {
    expect(nowMinutes("Asia/Kolkata", new Date("2026-12-19T07:51:00Z"))).toBe(minutesOf("13:21"));
  });

  it("greets by my day: morning from waking, noon, afternoon, evening, night before bed", () => {
    const at = (t: string, wake = "08:00", bed = "23:00") => greetingAt(minutesOf(t), minutesOf(wake), minutesOf(bed));
    expect(at("07:59")).toBe("Good night");
    expect(at("08:00")).toBe("Good morning");
    expect(at("11:59")).toBe("Good morning");
    expect(at("12:00")).toBe("Good noon");
    expect(at("13:00")).toBe("Good afternoon");
    expect(at("17:00")).toBe("Good evening");
    expect(at("22:44")).toBe("Good evening");
    expect(at("22:45")).toBe("Good night");
    expect(at("02:00")).toBe("Good night");
  });

  it("keeps the evening going past midnight with a late bedtime", () => {
    const at = (t: string) => greetingAt(minutesOf(t), minutesOf("07:00"), minutesOf("00:30"));
    expect(at("23:50")).toBe("Good evening");
    expect(at("00:10")).toBe("Good evening");
    expect(at("00:15")).toBe("Good night");
    expect(at("06:59")).toBe("Good night");
    expect(at("07:00")).toBe("Good morning");
  });
});
