import { beforeEach, describe, expect, it } from "vitest";

import { loadSteps, pickTask, saveSteps, sessionOf } from "./focus";

const todo = (id: string, done = false, pinned = false) => ({ id, done, pinned });

describe("pickTask", () => {
  const todos = [todo("a", true, true), todo("b"), todo("c", false, true)];
  it("prefers the to-do in the URL, even when done", () => {
    expect(pickTask(todos, "a")?.id).toBe("a");
  });
  it("falls back to the first open pinned to-do, then the first open one", () => {
    expect(pickTask(todos, "missing")?.id).toBe("c");
    expect(pickTask([todo("x", true), todo("y")], null)?.id).toBe("y");
    expect(pickTask([todo("x", true)], null)).toBeNull();
  });
});

describe("sessionOf", () => {
  it("counts sessions within each run before a long break", () => {
    expect(sessionOf(0, 4)).toEqual({ n: 1, of: 4 });
    expect(sessionOf(2, 4)).toEqual({ n: 3, of: 4 });
    expect(sessionOf(4, 4)).toEqual({ n: 1, of: 4 });
    expect(sessionOf(3, 0)).toEqual({ n: 1, of: 1 });
  });
});

describe("steps", () => {
  beforeEach(() => {
    // Tests run in Node: a tiny in-memory localStorage.
    const data = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
      clear: () => data.clear(),
      key: (i) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    };
  });
  it("keeps a checklist per to-do and forgets an empty one", () => {
    saveSteps("t1", [{ id: "1", text: "Write tests", done: true }]);
    expect(loadSteps("t1")).toEqual([{ id: "1", text: "Write tests", done: true }]);
    expect(loadSteps("t2")).toEqual([]);
    saveSteps("t1", []);
    expect(localStorage.length).toBe(0);
  });
  it("ignores broken data", () => {
    localStorage.setItem("dinacharya.focus.steps.free", "{not json");
    expect(loadSteps(null)).toEqual([]);
  });
});
