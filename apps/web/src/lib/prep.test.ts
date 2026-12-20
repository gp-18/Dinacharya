import { describe, expect, it } from "vitest";

import type { PrepItem } from "@/lib/api";

import { groupBy, percentOf, scoreTone, solvedText } from "./prep";

const item = (title: string, pattern: string, status: PrepItem["status"] = "todo", track: PrepItem["track"] = "dsa"): PrepItem => ({
  id: title,
  track,
  title,
  pattern,
  url: null,
  difficulty: null,
  status,
  solved_on: null,
  minutes: null,
  notes: "",
  note_page_id: null,
});

describe("prep helpers", () => {
  it("groups a track by pattern in first-seen order", () => {
    const groups = groupBy(
      [item("a", "Stack", "done"), item("b", "Arrays"), item("c", "Stack"), item("d", "", "todo"), item("e", "Stack", "done", "hld")],
      "dsa",
    );
    expect(groups.map((g) => [g.name, g.items.length, g.done])).toEqual([
      ["Stack", 2, 1],
      ["Arrays", 1, 0],
      ["Other", 1, 0],
    ]);
  });

  it("formats percentages, solved dates and scores", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
    expect(solvedText("2026-12-20", "2026-12-20", (d) => d)).toBe("solved today");
    expect(solvedText("2026-12-18", "2026-12-20", () => "18 Dec")).toBe("solved 18 Dec");
    expect(solvedText(null, "2026-12-20", (d) => d)).toBe("");
    expect(scoreTone(5)).toContain("green");
    expect(scoreTone(2)).toContain("danger");
  });
});
