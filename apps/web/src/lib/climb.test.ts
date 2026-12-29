import { describe, expect, it } from "vitest";

import { placeFlags, TRAIL, trailPoint } from "./climb";

describe("climb", () => {
  it("runs from the foot to the summit", () => {
    expect(trailPoint(0)).toEqual(TRAIL[0]);
    expect(trailPoint(100)).toEqual(TRAIL.at(-1));
    expect(trailPoint(150)).toEqual(TRAIL.at(-1));
    const ys = [0, 25, 50, 75, 100].map((p) => trailPoint(p).y);
    expect(ys).toEqual([...ys].sort((a, b) => b - a)); // higher progress, higher up
  });

  it("keeps labels on one side apart", () => {
    const flags = placeFlags([
      { id: "a", label: "A", percent: 50 },
      { id: "b", label: "B", percent: 51 },
      { id: "c", label: "C", percent: 52 },
    ]);
    const left = flags.filter((f) => f.side === "left");
    expect(left).toHaveLength(2);
    expect(Math.abs(left[0].labelAt.y - left[1].labelAt.y)).toBeGreaterThanOrEqual(28);
  });

  it("keeps labels at the foot in the picture, stacked upwards", () => {
    const flags = placeFlags(["a", "b", "c", "d"].map((id) => ({ id, label: id, percent: 0 })));
    const ys = flags.map((f) => f.labelAt.y);
    for (const f of flags) expect(f.labelAt.y).toBeLessThanOrEqual(TRAIL[0].y);
    for (const side of ["left", "right"]) {
      const same = flags.filter((f) => f.side === side).map((f) => f.labelAt.y);
      for (let i = 1; i < same.length; i++) expect(same[i - 1] - same[i]).toBeGreaterThanOrEqual(28);
    }
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });
});
