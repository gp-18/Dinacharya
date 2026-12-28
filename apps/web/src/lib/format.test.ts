import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  ago,
  daysBetween,
  formatAmount,
  formatDay,
  formatMinutes,
  formatRange,
  formatTime,
  isoWeek,
  minutesBefore,
  levelLabel,
  monthEnd,
  periodEnd,
  periodLabel,
  shiftTime,
  todayIn,
  weekStart,
} from "./format";

const TODAY = "2026-12-19"; // a Saturday

describe("calendar days", () => {
  it("adds days and months across boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addMonths("2026-12-19", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
    expect(daysBetween(TODAY, "2026-12-31")).toBe(12);
  });

  it("finds month ends, ISO weeks and their Mondays", () => {
    expect(monthEnd("2026-02-10")).toBe("2026-02-28");
    expect(monthEnd("2028-02-10")).toBe("2028-02-29");
    expect(weekStart(TODAY)).toBe("2026-12-14");
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(isoWeek(TODAY)).toBe(51);
    expect(isoWeek("2027-01-01")).toBe(53); // belongs to 2026's last week
    expect(isoWeek("2025-12-29")).toBe(1); // belongs to 2026's first week
    expect(periodEnd("week", "2026-12-28")).toBe("2027-01-03");
    expect(periodEnd("month", "2026-12-01")).toBe("2026-12-31");
  });

  it("reads today in a timezone, not the browser's", () => {
    const now = new Date("2026-12-19T20:00:00Z");
    expect(todayIn("Asia/Kolkata", now)).toBe("2026-12-20");
    expect(todayIn("America/New_York", now)).toBe("2026-12-19");
    expect(todayIn("Not/AZone", now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("labels", () => {
  it("labels goal periods like the mockups", () => {
    expect(periodLabel("month", "2026-12-01", TODAY)).toBe("Month · December");
    expect(periodLabel("week", "2026-12-14", TODAY)).toBe("Week 51 · 14–20 Dec");
    expect(periodLabel("day", TODAY, TODAY)).toBe("Today");
    expect(periodLabel("day", "2026-12-21", TODAY)).toBe("Mon 21 Dec");
    expect(levelLabel("week", "2026-12-14", TODAY)).toBe("Week 51");
    expect(formatRange("2026-12-28", "2027-01-03")).toBe("28 Dec – 3 Jan");
    expect(formatDay(TODAY)).toBe("Sat 19 Dec");
  });

  it("formats minutes, times and amounts", () => {
    expect(formatMinutes(25)).toBe("25 m");
    expect(formatMinutes(90)).toBe("1 h 30 m");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatTime("19:30:00")).toBe("7:30 pm");
    expect(formatTime("00:05")).toBe("12:05 am");
    expect(formatTime("12:00:00")).toBe("12:00 pm");
    expect(formatAmount(10000, "₹")).toBe("₹10,000");
    expect(formatAmount(150000, "rupees")).toBe("₹1,50,000");
    expect(formatAmount(1.5, "h")).toBe("1.5 h");
    expect(formatAmount(2, null)).toBe("2");
  });
});

describe("minutesBefore", () => {
  it("gives the reminder time, wrapping past midnight", () => {
    expect(minutesBefore("09:00")).toBe("08:50");
    expect(minutesBefore("07:05")).toBe("06:55");
    expect(minutesBefore("00:05")).toBe("23:55");
  });
});

describe("ago", () => {
  it("reads like a person would say it", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(ago("2026-12-19T11:59:40Z", now)).toBe("just now");
    expect(ago("2026-12-19T11:48:00Z", now)).toBe("12 min ago");
    expect(ago("2026-12-19T09:00:00Z", now)).toBe("3 h ago");
    expect(ago("2026-12-14T09:00:00Z", now)).toBe("5 days ago");
  });
});

describe("shiftTime", () => {
  it("moves the end by as much as the start moved, past midnight too", () => {
    expect(shiftTime("11:00", "10:00", "10:30")).toBe("11:30");
    expect(shiftTime("11:00", "10:00", "08:45")).toBe("09:45");
    expect(shiftTime("23:30", "22:30", "23:15")).toBe("00:15");
  });
});
