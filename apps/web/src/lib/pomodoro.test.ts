import { describe, expect, it } from "vitest";

import { alarmFor, clock, finished, nextKind, pause, remainingMs, resume, spentMinutes, start } from "./pomodoro";

describe("pomodoro timer", () => {
  it("counts down from the clock, pauses and resumes", () => {
    const t = start("focus", 25, 0, "todo-1");
    expect(remainingMs(t, 60_000)).toBe(24 * 60_000);
    const p = pause(t, 5 * 60_000);
    expect(remainingMs(p, 99 * 60_000)).toBe(20 * 60_000); // time stands still while paused
    const r = resume(p, 10 * 60_000);
    expect(remainingMs(r, 15 * 60_000)).toBe(15 * 60_000);
    expect(finished(r, 30 * 60_000)).toBe(true);
    expect(spentMinutes(p, 0)).toBe(5);
  });

  it("counts only time on the clock as spent, never a pause", () => {
    // 10 minutes in, paused for 20, resumed for 5 more, then stopped: 15 focused, 35 on the wall.
    const paused = pause(start("focus", 25, 0), 10 * 60_000);
    const resumed = resume(paused, 30 * 60_000);
    expect(spentMinutes(resumed, 35 * 60_000)).toBe(15);
    expect(spentMinutes(paused, 30 * 60_000)).toBe(10); // stopped while paused
  });

  it("picks the next session and formats the clock", () => {
    expect(nextKind("focus", 4, 4)).toBe("long");
    expect(nextKind("focus", 3, 4)).toBe("short");
    expect(nextKind("short", 3, 4)).toBe("focus");
    expect(clock(25 * 60_000)).toBe("25:00");
    expect(clock(61_500)).toBe("01:02");
  });
});

describe("alarm text", () => {
  it("says what comes next", () => {
    const focus = start("focus", 25, 0);
    expect(alarmFor(focus, "short", 5)).toEqual({ title: "Focus done ✓", body: "25 minutes of focus. Time for a 5-minute break." });
    expect(alarmFor(focus, "long", 15).body).toBe("25 minutes of focus. Time for a 15-minute long break.");
    expect(alarmFor(start("short", 5, 0), "focus", 25)).toEqual({ title: "Break over", body: "Ready for the next focus session?" });
  });
});
