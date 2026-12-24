import { describe, expect, it } from "vitest";

import { firstStepNote, isPutOff } from "./put-off";

describe("isPutOff", () => {
  it("flags an open, untimed to-do moved three or more times", () => {
    expect(isPutOff({ done: false, time: null, times_moved: 3 })).toBe(true);
    expect(isPutOff({ done: false, time: null, times_moved: 7 })).toBe(true);
  });
  it("leaves it alone when moved less, done, or given a time", () => {
    expect(isPutOff({ done: false, time: null, times_moved: 2 })).toBe(false);
    expect(isPutOff({ done: true, time: null, times_moved: 5 })).toBe(false);
    expect(isPutOff({ done: false, time: "18:00:00", times_moved: 5 })).toBe(false);
    expect(isPutOff({ done: false })).toBe(false);
  });
});

it("keeps the big to-do's name in the first step's note", () => {
  expect(firstStepNote("File taxes")).toBe("First step of “File taxes”");
});
