import { describe, expect, it } from "vitest";

import type { QuickAddPreview } from "@/lib/api";

import { repeatText, summarise } from "./quick-add";
import { isCommandK, isTypingTarget } from "./shortcuts";

const TODAY = "2026-12-19";

function preview(over: Partial<QuickAddPreview>): QuickAddPreview {
  return {
    kind: "todo",
    title: "Call Rahul",
    date: null,
    time: null,
    amount: null,
    rrule: null,
    weekdays: [],
    day_of_month: null,
    event_kind: null,
    method: null,
    tags: [],
    saves_as: "inbox",
    ...over,
  };
}

describe("repeatText", () => {
  it("describes the rules the parser makes", () => {
    expect(repeatText(preview({ rrule: "FREQ=DAILY" }))).toBe("Every day");
    expect(repeatText(preview({ rrule: "FREQ=DAILY;INTERVAL=3" }))).toBe("Every 3 days");
    expect(repeatText(preview({ rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR", weekdays: [1, 3, 5] }))).toBe("Every Mon, Wed, Fri");
    expect(repeatText(preview({ rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", weekdays: [1, 2, 3, 4, 5] }))).toBe("Every weekday");
    expect(repeatText(preview({ rrule: "FREQ=MONTHLY;BYMONTHDAY=22", day_of_month: 22 }))).toBe("Every month on the 22nd");
    expect(repeatText(preview({ rrule: "FREQ=MONTHLY;BYMONTHDAY=11", day_of_month: 11 }))).toBe("Every month on the 11th");
    expect(repeatText(preview({ rrule: "FREQ=YEARLY" }))).toBe("Every year");
    expect(repeatText(preview({}))).toBeNull();
  });
});

describe("summarise", () => {
  it("says a dated to-do saves as a to-do", () => {
    const s = summarise(preview({ time: "19:00:00", date: TODAY, saves_as: "todo" }), TODAY);
    expect(s).toEqual({ kind: "To-do", details: ["Today", "7:00 pm"], destination: "Saves as a to-do for today." });
    expect(summarise(preview({ date: "2026-12-21", saves_as: "todo" }), TODAY).destination).toBe("Saves as a to-do for Mon 21 Dec.");
  });

  it("says other kinds wait in the Inbox until their phase", () => {
    const bill = summarise(
      preview({ kind: "bill", amount: 999, rrule: "FREQ=MONTHLY;BYMONTHDAY=5", day_of_month: 5, tags: ["bills"] }),
      TODAY,
    );
    expect(bill.details).toEqual(["₹999", "Every month on the 5th", "#bills"]);
    expect(bill.destination).toBe("Goes to your Inbox for now. Bills arrive in phase 7");
    expect(summarise(preview({ kind: "inbox" }), TODAY).destination).toBe("No date, so it goes to your Inbox.");
  });
});

describe("shortcuts", () => {
  const el = (tagName: string, extra: object = {}) => ({ tagName, ...extra }) as unknown as EventTarget;

  it("knows when a key press is typing", () => {
    expect(isTypingTarget(el("INPUT", { type: "text" }))).toBe(true);
    expect(isTypingTarget(el("INPUT", { type: "checkbox" }))).toBe(false);
    expect(isTypingTarget(el("TEXTAREA"))).toBe(true);
    expect(isTypingTarget(el("DIV", { isContentEditable: true }))).toBe(true);
    expect(isTypingTarget(el("BUTTON"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("matches Ctrl+K and Cmd+K only", () => {
    const key = (over: object) => ({ key: "k", ctrlKey: false, metaKey: false, altKey: false, ...over });
    expect(isCommandK(key({ ctrlKey: true }))).toBe(true);
    expect(isCommandK(key({ metaKey: true, key: "K" }))).toBe(true);
    expect(isCommandK(key({}))).toBe(false);
    expect(isCommandK(key({ ctrlKey: true, altKey: true }))).toBe(false);
  });
});
