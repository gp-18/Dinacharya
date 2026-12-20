import { describe, expect, it } from "vitest";

import type { Candidate } from "@/lib/api";

import { initialKept, overMessage, plannedMinutes, toggleStar } from "./plan-day";

const c = (key: string, kind: Candidate["kind"], minutes: number): Candidate => ({
  key,
  kind,
  title: key,
  meta: "",
  minutes,
  hard: kind === "goal",
  dont_miss_twice: false,
  starred: false,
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
  });

  it("sums kept and starred estimates plus habits", () => {
    expect(plannedMinutes(items, new Set(["todo:a"]), new Set(["inbox:c"]), 20)).toBe(85);
  });

  it("warns only when over capacity", () => {
    expect(overMessage(300, 300)).toBeNull();
    expect(overMessage(390, 300)).toContain("1 h 30 m over");
  });
});
