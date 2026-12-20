import { describe, expect, it } from "vitest";

import { adjustedAreas, areaText, hourLabel, hours, signedPercent } from "./progress";

const area = (unit: string | null, done: number, planned: number) => ({ key: "k", label: "L", unit, done, planned, percent: null, lower_is_better: false });

describe("progress formatting", () => {
  it("shows minutes as hours", () => {
    expect(hours(1100)).toBe("18.3 h");
    expect(hours(45)).toBe("45 m");
  });

  it("formats areas by unit", () => {
    expect(areaText(area("min", 90, 240))).toEqual({ done: "1.5 h", planned: "4 h" });
    expect(areaText(area("₹", 4210, 6000))).toEqual({ done: "₹4,210", planned: "₹6,000" });
    expect(areaText(area("to-dos", 24, 31))).toEqual({ done: "24", planned: "31" });
  });
});

describe("insights formatting", () => {
  it("labels hours of the day", () => {
    expect([0, 6, 11, 12, 15, 23].map(hourLabel)).toEqual(["12a", "6a", "11a", "12p", "3p", "11p"]);
  });

  it("signs percentages", () => {
    expect([40, -8, 0].map(signedPercent)).toEqual(["+40%", "−8%", "0%"]);
  });

  it("lists only the areas that are scaled", () => {
    expect(adjustedAreas([{ area: "DSA", scale: 1.4 }, { area: "Reading", scale: 1 }, { area: "Errands", scale: 0.8 }])).toEqual(["DSA +40%", "Errands −20%"]);
  });
});
