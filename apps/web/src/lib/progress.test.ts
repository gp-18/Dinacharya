import { describe, expect, it } from "vitest";

import { areaText, hours } from "./progress";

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
