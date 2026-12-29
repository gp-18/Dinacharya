import { describe, expect, it } from "vitest";

import type { CalendarItem, TimeBlock, Todo } from "@/lib/api";

import { allDayItems, dayEntries, lanes, nextFree, todoLength } from "./day";

const block = (id: string, start: string, end: string, over: Partial<TimeBlock> = {}) =>
  ({ id, title: id, date: "2026-12-30", start_time: start, end_time: end, kind: "other", todo_id: null, ...over }) as TimeBlock;
const todo = (id: string, over: Partial<Todo> = {}) => ({ id, title: id, time: null, est_minutes: null, done: false, ...over }) as Todo;
const item = (kind: CalendarItem["kind"], title: string, over: Partial<CalendarItem> = {}) =>
  ({ kind, ref_id: title, title, date: "2026-12-30", time: null, end_time: null, done: false, ...over }) as CalendarItem;

describe("dayEntries", () => {
  it("puts blocks, timed to-dos and events in one list", () => {
    const entries = dayEntries(
      [block("Gym", "18:00:00", "19:00:00")],
      [todo("Call bank", { time: "15:30:00" }), todo("SQL", { time: "09:00:00", est_minutes: 90 }), todo("Any time")],
      [
        item("event", "Stand-up", { time: "09:30:00", end_time: "09:45:00" }),
        item("event", "Overnight train", { time: "23:45:00", end_time: "06:00:00" }),
        item("birthday", "Asha"),
        item("todo", "Call bank", { time: "15:30:00" }),
      ],
    );
    expect(entries.map((e) => [e.title, e.start, e.end])).toEqual([
      ["SQL", 540, 630],
      ["Stand-up", 570, 585],
      ["Call bank", 930, 960],
      ["Gym", 1080, 1140],
      ["Overnight train", 1425, 1440],
    ]);
  });

  it("shows a planned to-do once, as its block, and done when it's ticked", () => {
    const entries = dayEntries([block("SQL", "10:00:00", "11:00:00", { todo_id: "SQL", kind: "focus" })], [todo("SQL", { time: "10:00:00", done: true })], []);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ key: "block:SQL", done: true, focus: true, todoId: "SQL" });
  });
});

it("takes a to-do's length from its estimate, then a share in hours or minutes", () => {
  const share = (value: number, unit: string | null) => todoLength({ est_minutes: null, share: { value, unit } });
  expect([share(1.5, "h"), share(20, "min"), share(2, "problems"), share(0, "h")]).toEqual([90, 20, 30, 30]);
  expect(todoLength({ est_minutes: 25, share: { value: 1, unit: "h" } })).toBe(25);
  expect(todoLength({ est_minutes: null, share: null })).toBe(30);
});

it("keeps all-day things apart, without the to-dos", () => {
  const items = [item("birthday", "Asha"), item("bill", "Rent"), item("todo", "Tidy"), item("goal", "3 from your goals"), item("event", "Call", { time: "10:00:00" })];
  expect(allDayItems(items).map((i) => i.title)).toEqual(["Asha", "Rent"]);
});

describe("lanes", () => {
  const place = (...spans: [string, string, string][]) => {
    const entries = dayEntries(spans.map(([id, a, b]) => block(id, a, b)), [], []);
    return Object.fromEntries([...lanes(entries)].map(([key, l]) => [key.slice(6), `${l.lane + 1}/${l.lanes}`]));
  };
  it("gives overlapping entries their own column and everything else the full width", () => {
    expect(place(["a", "09:00", "11:00"], ["b", "09:30", "10:00"], ["c", "10:00", "10:30"], ["d", "11:00", "12:00"])).toEqual({ a: "1/2", b: "2/2", c: "2/2", d: "1/1" });
    expect(place(["a", "09:00", "10:00"], ["b", "09:00", "10:00"], ["c", "09:00", "10:00"])).toEqual({ a: "1/3", b: "2/3", c: "3/3" });
  });
  it("counts short ones as long as they're drawn", () => {
    expect(place(["a", "09:00", "09:15"], ["b", "09:15", "09:30"])).toEqual({ a: "1/2", b: "2/2" });
  });
});

describe("nextFree", () => {
  const [wake, bed] = [420, 1380];
  const busy = [
    { start: 600, end: 660 },
    { start: 690, end: 705 },
  ];
  it("starts on the next quarter hour that leaves time for the reminder", () => {
    expect(nextFree([], 540, 30, wake, bed)).toBe(555);
    expect(nextFree([], 548, 30, wake, bed)).toBe(570);
    expect(nextFree([], 100, 30, wake, bed)).toBe(wake);
    expect(nextFree([], -Infinity, 30, wake, bed)).toBe(wake); // a later day
  });
  it("goes around what's already there", () => {
    expect(nextFree(busy, 580, 30, wake, bed)).toBe(660);
    expect(nextFree(busy, 580, 45, wake, bed)).toBe(705);
    expect(nextFree([{ start: 600, end: 610 }], 580, 30, wake, bed)).toBe(615);
  });
  it("gives nothing once the day is full, and allows a bedtime after midnight", () => {
    expect(nextFree([], 1350, 30, wake, bed)).toBeNull();
    expect(nextFree([], 1350, 30, wake, 30)).toBe(1365);
    expect(nextFree([], 1430, 30, wake, 30)).toBeNull();
  });
});
