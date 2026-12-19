import { describe, expect, it } from "vitest";

import { buildRrule, offsetLabel, parseRrule, repeatText } from "./events";

describe("repeat rules", () => {
  it("builds and reads back the same rule", () => {
    const cases = [
      { freq: "none", interval: 1, ends: { kind: "never" } },
      { freq: "WEEKLY", interval: 1, ends: { kind: "never" } },
      { freq: "DAILY", interval: 2, ends: { kind: "after", count: 10 } },
      { freq: "MONTHLY", interval: 1, ends: { kind: "on", date: "2027-06-30" } },
    ] as const;
    for (const repeat of cases) expect(parseRrule(buildRrule(repeat))).toEqual(repeat);
  });

  it("writes RRULE bodies the API understands", () => {
    expect(buildRrule({ freq: "YEARLY", interval: 1, ends: { kind: "never" } })).toBe("FREQ=YEARLY");
    expect(buildRrule({ freq: "WEEKLY", interval: 2, ends: { kind: "on", date: "2027-01-31" } })).toBe(
      "FREQ=WEEKLY;INTERVAL=2;UNTIL=20270131",
    );
  });

  it("treats unknown rules as no repeat and describes repeats", () => {
    expect(parseRrule("FREQ=HOURLY").freq).toBe("none");
    expect(repeatText(parseRrule("FREQ=DAILY;INTERVAL=3;COUNT=5"))).toBe("Every 3 days, 5 times");
  });
});

describe("offset labels", () => {
  it("reads naturally", () => {
    expect(offsetLabel(0, true)).toBe("On the day");
    expect(offsetLabel(0, false)).toBe("At the time");
    expect(offsetLabel(30, false)).toBe("30 min before");
    expect(offsetLabel(60, false)).toBe("1 hour before");
    expect(offsetLabel(2880, true)).toBe("2 days before");
    expect(offsetLabel(10080, true)).toBe("1 week before");
  });
});
