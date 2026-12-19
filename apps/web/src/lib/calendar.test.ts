import { describe, expect, it } from "vitest";

import type { CalendarItem } from "@/lib/api";

import { byDate, monthGrid, step, viewRange } from "./calendar";

const item = (date: string, title: string): CalendarItem => ({
  kind: "todo",
  ref_id: title,
  title,
  date,
  time: null,
  end_time: null,
  done: false,
  movable: true,
  href: null,
});

describe("calendar", () => {
  it("lays a month out in Monday-first weeks", () => {
    const grid = monthGrid("2026-12-19");
    expect(grid[0]).toBe("2026-11-30");
    expect(grid.at(-1)).toBe("2027-01-03");
    expect(grid).toHaveLength(35);
    expect(monthGrid("2027-02-01")).toHaveLength(28); // Feb 2027 starts on a Monday
    expect(monthGrid("2026-08-01")).toHaveLength(42); // starts Saturday, ends Monday
  });

  it("gives each view its range and steps", () => {
    expect(viewRange("week", "2026-12-19")).toEqual({ start: "2026-12-14", end: "2026-12-20" });
    expect(viewRange("day", "2026-12-19")).toEqual({ start: "2026-12-19", end: "2026-12-19" });
    expect(step("month", "2026-12-19", 1)).toBe("2027-01-01");
    expect(step("week", "2026-12-19", -1)).toBe("2026-12-12");
    expect(step("day", "2026-12-31", 1)).toBe("2027-01-01");
  });

  it("groups items by day in order", () => {
    const map = byDate([item("2026-12-01", "a"), item("2026-12-02", "b"), item("2026-12-01", "c")]);
    expect(map.get("2026-12-01")?.map((i) => i.title)).toEqual(["a", "c"]);
  });
});
