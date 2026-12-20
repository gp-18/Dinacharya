import { describe, expect, it } from "vitest";

import { agoText, dueText, initial, rhythmText, touchStatus } from "./family";

describe("family helpers", () => {
  it("describes due days", () => {
    expect(dueText(0)).toBe("Today");
    expect(dueText(1)).toBe("Tomorrow");
    expect(dueText(4)).toBe("In 4 days");
    expect(dueText(-1)).toBe("1 day late");
    expect(dueText(-3)).toBe("3 days late");
  });

  it("describes the last contact", () => {
    expect(agoText(null, "2026-12-20")).toBe("never");
    expect(agoText("2026-12-20", "2026-12-20")).toBe("today");
    expect(agoText("2026-12-19", "2026-12-20")).toBe("yesterday");
    expect(agoText("2026-12-14", "2026-12-20")).toBe("6 days ago");
  });

  it("names rhythms", () => {
    expect(rhythmText(1)).toBe("Every day");
    expect(rhythmText(7)).toBe("Every week");
    expect(rhythmText(14)).toBe("Every 2 weeks");
    expect(rhythmText(30)).toBe("Every month");
    expect(rhythmText(10)).toBe("Every 10 days");
  });

  it("works out keep-in-touch status", () => {
    expect(touchStatus({ contact_due_on: null }, "2026-12-20")).toBeNull();
    expect(touchStatus({ contact_due_on: "2026-12-19" }, "2026-12-20")).toBe("overdue");
    expect(touchStatus({ contact_due_on: "2026-12-20" }, "2026-12-20")).toBe("today");
    expect(touchStatus({ contact_due_on: "2026-12-27" }, "2026-12-20")).toBe("ok");
    expect(initial(" riya")).toBe("R");
  });
});
