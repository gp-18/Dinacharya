import { describe, expect, it } from "vitest";

import { speechError, tidySpeech } from "./speech";

describe("speech", () => {
  it("writes times the way quick add reads them", () => {
    expect(tidySpeech("Call Rahul at 7 p.m.")).toBe("Call Rahul at 7pm");
    expect(tidySpeech("standup 9:30 a.m. tomorrow")).toBe("standup 9:30am tomorrow");
    expect(tidySpeech("gym at 6 PM")).toBe("gym at 6pm");
    expect(tidySpeech("  buy   milk. ")).toBe("buy milk");
    expect(tidySpeech("take 2 amla pills")).toBe("take 2 amla pills");
  });

  it("explains what went wrong, and says nothing when it was cancelled", () => {
    expect(speechError("aborted")).toBeNull();
    expect(speechError("not-allowed")).toContain("microphone");
    expect(speechError("anything")).toContain("type");
  });
});
