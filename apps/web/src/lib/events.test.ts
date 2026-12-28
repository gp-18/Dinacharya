import { describe, expect, it } from "vitest";

import { buildRrule, isOvernight, offsetLabel, parseRrule, repeatExtra, repeatText, ruleToSave } from "./events";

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

describe("events from Google Calendar", () => {
  const rule = "FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE,FR";

  it("keeps a rule these fields can't show until the repeat is changed", () => {
    const shown = parseRrule(rule);
    expect(ruleToSave(rule, shown)).toBe(rule);
    expect(ruleToSave(rule, { ...shown, interval: 2 })).toBe("FREQ=WEEKLY;INTERVAL=2");
    expect(ruleToSave(rule, { ...shown, freq: "none" })).toBeNull();
    expect(ruleToSave(null, { freq: "DAILY", interval: 1, ends: { kind: "never" } })).toBe("FREQ=DAILY");
    expect(ruleToSave(null, parseRrule(null))).toBeNull();
  });

  it("says what such a rule adds", () => {
    expect(repeatExtra(rule)).toBe("On Mon, Wed, Fri");
    expect(repeatExtra("FREQ=MONTHLY;BYDAY=2TU")).toBe("On the days set in Google Calendar");
    expect(repeatExtra("FREQ=MONTHLY;BYMONTHDAY=5")).toBe("On the days set in Google Calendar");
    expect(repeatExtra("FREQ=DAILY;COUNT=3")).toBeNull();
    expect(repeatExtra(null)).toBeNull();
  });

  it("tells overnight from longer events", () => {
    const e = { start_date: "2027-01-01", time: "22:00:00", end_date: "2027-01-02", end_time: "06:00:00" };
    expect(isOvernight(e)).toBe(true);
    expect(isOvernight({ ...e, end_time: "23:00:00" })).toBe(false);
    expect(isOvernight({ ...e, end_date: "2027-01-03" })).toBe(false);
    expect(isOvernight({ ...e, end_date: null })).toBe(false);
  });
});
