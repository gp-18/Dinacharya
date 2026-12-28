import { describe, expect, it } from "vitest";

import { swipeAction } from "./haptics";

describe("swipeAction", () => {
  it("needs a long enough swipe, or a short fast one", () => {
    expect(swipeAction(100, 0)).toBe("right");
    expect(swipeAction(-100, 0)).toBe("left");
    expect(swipeAction(50, 0)).toBeNull();
    expect(swipeAction(50, 900)).toBe("right");
    expect(swipeAction(-50, -900)).toBe("left");
    expect(swipeAction(20, 900)).toBeNull();
  });
});
