import { describe, expect, it } from "vitest";

import { inOrder, matches, partAt, slots, toLines, writtenCount } from "./manifest";

describe("3-6-9", () => {
  it("picks the session by the hour", () => {
    expect([partAt(6), partAt(11), partAt(12), partAt(16), partAt(17), partAt(23)]).toEqual([
      "morning",
      "morning",
      "afternoon",
      "afternoon",
      "evening",
      "evening",
    ]);
  });

  it("counts written lines and keeps their places", () => {
    expect(writtenCount(["a", " ", "b"])).toBe(2);
    expect(slots(["a", "", "c"], 6)).toEqual(["a", "", "c", "", "", ""]);
    expect(toLines(["a ", "", "c", "", " "])).toEqual(["a", "", "c"]);
  });

  it("matches the line whatever the case, spacing or full stop", () => {
    expect(matches("i am  calm.", "I am calm")).toBe(true);
    expect(matches("I am calm and rich", "I am calm")).toBe(false);
    expect(matches("anything", "")).toBe(false);
  });

  it("puts the list in my order, with anything new on top", () => {
    const list = ["a", "b", "c", "new"].map((id) => ({ id }));
    expect(inOrder(list, ["c", "a", "b"]).map((m) => m.id)).toEqual(["new", "c", "a", "b"]);
    expect(list[0].id).toBe("a"); // the list itself isn't changed
  });
});
