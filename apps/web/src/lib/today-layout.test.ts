import { describe, expect, it } from "vitest";

import { DEFAULT_ORDER, laptopColumns, move, normalize, shown } from "./today-layout";

describe("Today layout", () => {
  it("repairs a saved layout: drops unknown cards, adds new ones, removes repeats", () => {
    const fixed = normalize({ order: ["todos", "nope", "todos", "now"], hidden: ["mood", "x"] });
    expect(fixed.order.indexOf("todos")).toBeLessThan(fixed.order.indexOf("now")); // as saved
    expect(new Set(fixed.order)).toEqual(new Set(DEFAULT_ORDER));
    expect(fixed.order).toHaveLength(DEFAULT_ORDER.length);
    expect(fixed.hidden).toEqual(["mood"]);
    expect(normalize(null)).toEqual({ order: DEFAULT_ORDER, hidden: [] });
    expect(normalize("junk")).toEqual({ order: DEFAULT_ORDER, hidden: [] });
  });

  it("keeps the user's relative order", () => {
    const fixed = normalize({ order: ["mood", "now"] });
    expect(fixed.order.indexOf("mood")).toBeLessThan(fixed.order.indexOf("now"));
  });

  it("moves a card up or down, never past the ends", () => {
    expect(move(["a", "b", "c"] as never, "b" as never, -1)).toEqual(["b", "a", "c"]);
    expect(move(["a", "b"] as never, "a" as never, -1)).toEqual(["a", "b"]);
    expect(move(["a", "b"] as never, "b" as never, 1)).toEqual(["a", "b"]);
  });

  it("hides cards everywhere, and splits the rest into laptop columns", () => {
    const layout = { order: DEFAULT_ORDER, hidden: ["wisdom", "mood"] as const };
    const l = { order: [...layout.order], hidden: [...layout.hidden] };
    expect(shown(l)).not.toContain("wisdom");
    const cols = laptopColumns(l);
    expect(cols.top).toEqual(["hero", "now", "strips", "tiles"]);
    expect(cols.main).toEqual(["todos", "timeline", "goals"]);
    expect(cols.side).toEqual(["habits", "pomodoro", "manifest", "attention", "coming"]);
  });
});
