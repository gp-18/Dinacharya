import { describe, expect, it } from "vitest";

import type { SavingsChallenge } from "@/lib/api";

import { cellState, ladderProblem, lastWeekAmount, PRESETS, standing, withTick } from "./savings";

function challenge(overrides: Partial<SavingsChallenge> = {}): SavingsChallenge {
  const weeks = Array.from({ length: 52 }, (_, i) => ({
    week: i + 1,
    amount: (i + 1) * 100,
    starts_on: "2026-12-14",
    saved_on: null as string | null,
  }));
  return {
    id: "c1",
    title: "₹100 ladder",
    start_amount: 100,
    goal_amount: 137_800,
    start_date: "2026-12-14",
    end_date: "2027-12-12",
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

describe("savings ladder", () => {
  it("previews the last week of both charts", () => {
    expect(lastWeekAmount(100, 137_800)).toBe(5_200);
    expect(lastWeekAmount(75, 100_000)).toBe(3_770);
    expect(PRESETS.every((p) => ladderProblem(p.start, p.goal) === null)).toBe(true);
  });

  it("explains a ladder that can't work", () => {
    expect(ladderProblem(0, 1000)).toMatch(/at least ₹5/);
    expect(ladderProblem(102, 137_800)).toMatch(/multiples of ₹5/);
    expect(ladderProblem(100, 5_000)).toMatch(/at least ₹5,200/);
    expect(ladderProblem(100, 20_000_000)).toMatch(/under/);
  });
});

describe("challenge standing", () => {
  it("reads on track, this week, behind, upcoming, ended and completed", () => {
    expect(standing(challenge({ weeks_owed: 0 }), "2026-12-19")).toEqual({ tone: "green", label: "On track" });
    expect(standing(challenge(), "2026-12-19").tone).toBe("amber");
    expect(standing(challenge({ weeks_owed: 3 }), "2026-12-19")).toEqual({ tone: "coral", label: "3 weeks to catch up" });
    expect(standing(challenge({ current_week: null }), "2026-12-01").label).toBe("Starts Mon 14 Dec");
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
