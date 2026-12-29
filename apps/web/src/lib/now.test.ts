import { describe, expect, it } from "vitest";

import { inMinutes, nowState } from "./now";

const todo = (id: string, extra: Partial<{ done: boolean; pinned: boolean }> = {}) => ({
  id,
  title: id,
  done: false,
  pinned: false,
  ...extra,
});
const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const slot = (title: string, start: string, end: string, focus = false, todoId: string | null = null, done = false) => ({
  title,
  start: at(start),
  end: at(end),
  focus,
  todoId,
  done,
});

describe("nowState", () => {
  const todos = [todo("Call bank"), todo("DSA", { pinned: true }), todo("Design", { pinned: true, done: true }), todo("Tidy")];
  const day = [
    slot("Errands", "10:00", "11:00"),
    slot("Deep work", "10:00", "11:30", true, "DSA"),
    slot("Finished already", "12:00", "12:30", false, "Design", true),
    slot("Call bank", "15:30", "16:00", false, "Call bank"),
    slot("Team meeting", "18:00", "19:00"),
  ];

  it("prefers a focus block happening now, and opens its task", () => {
    const s = nowState(todos, day, 10 * 60 + 15);
    expect(s.current).toEqual({ title: "Deep work", at: 600, until: 690, todoId: "DSA" });
    expect(s.next).toEqual({ title: "Call bank", at: 930, todoId: "Call bank" });
    expect(s.focusTodo).toBe("DSA");
    expect(s.top.map((t) => t.id)).toEqual(["DSA", "Design"]);
  });

  it("between blocks: nothing current, next is the earliest timed thing", () => {
    const s = nowState(todos, day, 16 * 60);
    expect(s.current).toBeNull();
    expect(s.next?.title).toBe("Team meeting");
  });

  it("a to-do with a time is current until its slot ends", () => {
    expect(nowState(todos, day, at("15:45"))).toMatchObject({ current: { title: "Call bank", until: 960 }, focusTodo: "Call bank" });
  });

  it("falls back to the first open top item, then any open to-do", () => {
    expect(nowState(todos, [], 8 * 60).focusTodo).toBe("DSA");
    expect(nowState([todo("Tidy")], [], 8 * 60).focusTodo).toBe("Tidy");
    expect(nowState([todo("x", { done: true })], [], 8 * 60).focusTodo).toBeNull();
  });
});

it("says how long until", () => {
  expect([inMinutes(45), inMinutes(60), inMinutes(130)]).toEqual(["in 45 m", "in 1 h", "in 2 h 10 m"]);
});
