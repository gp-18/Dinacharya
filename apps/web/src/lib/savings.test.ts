import { describe, expect, it } from "vitest";

import type { SavingsChallenge } from "@/lib/api";

import { cellState, dueShort, standing, withTick } from "./savings";

function challenge(overrides: Partial<SavingsChallenge> = {}): SavingsChallenge {
  const weeks = Array.from({ length: 52 }, (_, i) => ({
    week: i + 1,
    amount: (i + 1) * 100,
    starts_on: "2026-12-13",
    due_on: "2026-12-19",
    saved_on: null as string | null,
  }));
  return {
    title: "A lakh in a year",
    start_amount: 75,
    goal_amount: 100_000,
    start_date: "2026-12-13",
    end_date: "2027-12-11",
    current_week: 1,
    saved: 0,
    weeks_saved: 0,
    weeks_owed: 1,
    owed_amount: 100,
    next_week: 1,
    weeks,
    ...overrides,
  };
}

describe("due dates", () => {
  it("shows the Saturday a week is due", () => {
    expect(dueShort(challenge().weeks[0])).toBe("19 Dec");
  });
});

describe("challenge standing", () => {
  it("reads on track, this week, behind, upcoming, ended and completed", () => {
    expect(standing(challenge({ weeks_owed: 0 }), "2026-12-19")).toEqual({ tone: "green", label: "On track" });
    expect(standing(challenge(), "2026-12-19").tone).toBe("amber");
    expect(standing(challenge({ weeks_owed: 3 }), "2026-12-19")).toEqual({ tone: "coral", label: "3 weeks to catch up" });
    expect(standing(challenge({ current_week: null }), "2026-12-01").label).toBe("Starts Sun 13 Dec");
    expect(standing(challenge({ current_week: null, weeks_saved: 40 }), "2028-01-01").label).toBe("Ended · 40 of 52 saved");
    expect(standing(challenge({ current_week: null, weeks_saved: 52 }), "2028-01-01").label).toBe("Completed");
  });

  it("marks this week's box and saved boxes", () => {
    const c = challenge({ current_week: 2 });
    expect(cellState(c.weeks[1], 2)).toBe("now");
    expect(cellState(c.weeks[0], 2)).toBe("open");
    expect(cellState({ ...c.weeks[0], saved_on: "2026-12-19" }, 2)).toBe("saved");
  });
});

describe("optimistic ticks", () => {
  it("ticks and unticks a box and its totals, and ignores a repeat", () => {
    const ticked = withTick(challenge(), 3, true, "2026-12-19");
    expect([ticked.saved, ticked.weeks_saved, ticked.weeks[2].saved_on]).toEqual([300, 1, "2026-12-19"]);
    expect(withTick(ticked, 3, true, "2026-12-19")).toBe(ticked);
    const back = withTick(ticked, 3, false, "2026-12-19");
    expect([back.saved, back.weeks_saved, back.weeks[2].saved_on]).toEqual([0, 0, null]);
  });
});
