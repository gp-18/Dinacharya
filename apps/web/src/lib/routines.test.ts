import { describe, expect, it } from "vitest";

import { reorder, stepsToday } from "./routines";

const habit = (id: string, extra = {}) => ({
  id,
  frequency: "daily" as const,
  weekdays: [] as number[],
  start_date: "2026-12-01",
  skipped_today: false,
  archived: false,
  done_today: false,
  ...extra,
});

describe("routines", () => {
  it("lists what today asks for, in the routine's order", () => {
    const habits = [
      habit("walk"),
      habit("water"),
      habit("gym", { frequency: "weekdays", weekdays: [1] }),
      habit("off", { skipped_today: true }),
      habit("other"),
    ];
    const steps = stepsToday({ habit_ids: ["water", "gym", "gone", "off", "walk"] }, habits, "2026-12-19"); // Saturday
    expect(steps.map((h) => h.id)).toEqual(["water", "walk"]);
  });

  it("moves an item one place", () => {
    expect(reorder(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(reorder(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
  });
});
