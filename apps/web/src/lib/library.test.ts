import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/format";
import { finishText, hoursText, learnColumns, learnLevel, shortDay } from "@/lib/library";

const TODAY = "2026-12-19"; // a Saturday

describe("library helpers", () => {
  it("levels learning minutes", () => {
    expect([0, 10, 30, 90, 150].map(learnLevel)).toEqual([0, 1, 2, 3, 4]);
  });

  it("lays 84 days out as Monday-first weeks", () => {
    const days = Array.from({ length: 84 }, (_, i) => ({ date: addDays(TODAY, i - 83), minutes: i === 83 ? 45 : 0 }));
    const cols = learnColumns(days);
    expect(cols.every((c) => c.length === 7)).toBe(true);
    // 84 days ending on a Saturday start on a Sunday: one extra column at the front.
    expect(cols).toHaveLength(13);
    expect(cols[0].slice(0, 6).every((c) => c === null)).toBe(true);
    const last = cols[cols.length - 1];
    expect(last[5]).toEqual({ date: TODAY, minutes: 45, level: 2 });
    expect(last[6]).toBeNull();
    expect(learnColumns([])).toEqual([]);
  });

  it("formats hours and days", () => {
    expect([25, 90, 840].map(hoursText)).toEqual(["25 min", "1.5 h", "14 h"]);
    expect(shortDay(TODAY, TODAY)).toBe("Today");
    expect(shortDay("2026-12-18", TODAY)).toBe("Yesterday");
    expect(shortDay("2026-12-15", TODAY)).toBe("Tue");
    expect(shortDay("2026-12-01", TODAY)).toBe("1 Dec");
    expect(finishText("2027-01-06")).toBe("around 6 Jan");
    expect(finishText(null)).toBeNull();
  });
});
