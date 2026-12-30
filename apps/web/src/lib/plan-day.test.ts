import { describe, expect, it } from "vitest";

import type { Candidate } from "@/lib/api";

import { initialKept, overMessage, plannedMinutes, scaleNote, toggleStar } from "./plan-day";

const c = (key: string, kind: Candidate["kind"], minutes: number, area: string | null = null, scale = 1): Candidate => ({
  key,
  kind,
  title: key,
  meta: "",
  minutes,
  area,
  scale,
  hard: kind === "goal",
  dont_miss_twice: false,
  starred: false,
  picked: kind !== "inbox",
  fixed_time: null,
});

const items = [c("todo:a", "goal", 50), c("todo:b", "own", 30), c("inbox:c", "inbox", 15)];

describe("plan my day", () => {
  it("allows at most three stars", () => {
    let s: ReadonlySet<string> = new Set();
    for (const k of ["a", "b", "c"]) s = toggleStar(s, k);
    expect(toggleStar(s, "d")).toBe(s);
    expect([...toggleStar(s, "a")]).toEqual(["b", "c"]);
  });

  it("keeps to-dos and starred inbox items by default", () => {
    expect([...initialKept(items, new Set())]).toEqual(["todo:a", "todo:b"]);
    expect(initialKept(items, new Set(["inbox:c"])).has("inbox:c")).toBe(true);
    const offered = { ...c("planned:step:d", "goal", 30), picked: false };
    expect([...initialKept([...items, offered], new Set())]).toEqual(["todo:a", "todo:b"]);
  });

  it("sums kept and starred estimates plus habits", () => {
    expect(plannedMinutes(items, new Set(["todo:a"]), new Set(["inbox:c"]), 20)).toBe(85);
  });

  it("warns only when over capacity", () => {
    expect(overMessage(300, 300)).toBeNull();
    expect(overMessage(390, 300)).toContain("1 h 30 m over");
  });

  it("explains scaled estimates for what's kept", () => {
    const scaled = [c("todo:d", "goal", 70, "DSA", 1.4), c("todo:e", "own", 25, "Your own", 0.85), c("todo:f", "goal", 30, "HLD", 1)];
    expect(scaleNote(scaled, new Set(["todo:d", "todo:e", "todo:f"]), new Set())).toBe(
      "Times include +40% for DSA and −15% for your own to-dos, from how long these took against your estimates over the last 4 weeks.",
    );
    expect(scaleNote(scaled, new Set(["todo:f"]), new Set())).toBeNull();
    expect(scaleNote(scaled, new Set(), new Set(["todo:d"]))).toContain("+40% for DSA, from");
  });
});
