import { describe, expect, it } from "vitest";

import { inMinutes, nowState } from "./now";

const todo = (id: string, extra: Partial<{ time: string; done: boolean; pinned: boolean }> = {}) => ({
  id,
  title: id,
  time: null,
  done: false,
  pinned: false,
  ...extra,
});
const block = (title: string, start: string, end: string, kind = "focus", todo_id: string | null = null) => ({
  title,
  start_time: `${start}:00`,
  end_time: `${end}:00`,
  kind,
  todo_id,
});

describe("nowState", () => {
  const todos = [todo("Call bank", { time: "15:30:00" }), todo("DSA", { pinned: true }), todo("Design", { pinned: true, done: true }), todo("Tidy")];
  const blocks = [block("Errands", "10:00", "11:00", "errands"), block("Deep work", "10:00", "11:30", "focus", "DSA"), block("Gym", "18:00", "19:00", "health")];

  it("prefers a focus block happening now, and opens its task", () => {
    const s = nowState(todos, blocks, 10 * 60 + 15);
    expect(s.current).toEqual({ title: "Deep work", at: 600, until: 690, todoId: "DSA" });
    expect(s.next).toEqual({ title: "Call bank", at: 930, todoId: "Call bank" });
    expect(s.focusTodo).toBe("DSA");
    expect(s.top.map((t) => t.id)).toEqual(["DSA", "Design"]);
  });

  it("between blocks: nothing current, next is the earliest timed thing", () => {
    const s = nowState(todos, blocks, 16 * 60);
    expect(s.current).toBeNull();
    expect(s.next?.title).toBe("Gym");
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
