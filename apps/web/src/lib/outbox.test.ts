import { describe, expect, it } from "vitest";

import { enqueue, flushOutbox, isQueued, orQueue, readOutbox, resultOf, type SendResult } from "./outbox";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

const draft = (label: string) => ({ method: "post" as const, url: "/api/quick-add", body: { text: label }, label });

describe("orQueue", () => {
  it("returns the answer when the call goes through", async () => {
    const store = memory();
    await expect(orQueue(draft("a"), async () => 42, store)).resolves.toBe(42);
    expect(readOutbox(store)).toEqual([]);
  });

  it("keeps the call when the network fails, and says so", async () => {
    const store = memory();
    const result = await orQueue(draft("Spent 340 on lunch"), () => Promise.reject(new TypeError("Failed to fetch")), store);
    expect(isQueued(result)).toBe(true);
    expect(readOutbox(store).map((e) => e.label)).toEqual(["Spent 340 on lunch"]);
  });

  it("passes the API's own errors through instead of queueing", async () => {
    const store = memory();
    await expect(orQueue(draft("x"), () => Promise.reject(new Error("Amount must be positive")), store)).rejects.toThrow(
      "Amount must be positive",
    );
    expect(readOutbox(store)).toEqual([]);
  });
});

describe("flushOutbox", () => {
  it("sends in order, drops what the API refuses, and stops at the first that must wait", async () => {
    const store = memory();
    for (const label of ["one", "bad", "two", "later", "three"]) enqueue(draft(label), store);
    const answers: Record<string, SendResult> = {
      one: { status: "sent" },
      bad: { status: "drop", message: "Habit not found" },
      two: { status: "sent" },
      later: { status: "retry" },
    };
    const seen: string[] = [];
    const result = await flushOutbox(async (e) => (seen.push(e.label), answers[e.label] ?? { status: "sent" }), store);
    expect(seen).toEqual(["one", "bad", "two", "later"]);
    expect(result).toEqual({ sent: 2, dropped: [{ label: "bad", message: "Habit not found" }] });
    expect(readOutbox(store).map((e) => e.label)).toEqual(["later", "three"]);
  });
});

describe("resultOf", () => {
  it("retries sign-in, rate limits and server errors; drops other refusals", () => {
    expect(resultOf(201, "")).toEqual({ status: "sent" });
    expect(resultOf(204, "")).toEqual({ status: "sent" });
    expect(resultOf(401, "")).toEqual({ status: "retry" });
    expect(resultOf(429, "")).toEqual({ status: "retry" });
    expect(resultOf(503, "")).toEqual({ status: "retry" });
    expect(resultOf(422, "Bad date")).toEqual({ status: "drop", message: "Bad date" });
  });
});
