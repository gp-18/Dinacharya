"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useFocusToday } from "@/lib/api/pomodoro";
import { useProfile } from "@/lib/api/profile";
import type { IsoDate } from "@/lib/format";
import * as P from "@/lib/pomodoro";

export const LABEL: Record<P.Kind, string> = { focus: "Focus", short: "Short break", long: "Long break" };

// The timer lives in localStorage so it survives reloads and is shared by every tab
// (and by the Today card and Focus mode). `next` is the suggested session after the
// last one ended; `round` counts endings.
type State = { timer: P.Timer | null; next: P.Kind; round: number };
const listeners = new Set<() => void>();
let cached: State | undefined;
const store = {
  subscribe(l: () => void) {
    listeners.add(l);
    const onStorage = () => {
      cached = { ...store.get(), timer: P.load() };
      l();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  },
  get: (): State => (cached ??= { timer: P.load(), next: "focus", round: 0 }),
  set(change: Partial<State>) {
    cached = { ...store.get(), ...change };
    if ("timer" in change) P.save(cached.timer);
    listeners.forEach((l) => l());
  },
};
const SERVER: State = { timer: null, next: "focus", round: 0 };

// A clock that ticks twice a second while anything is listening.
let nowCache = 0;
const tickers = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | undefined;
const clockStore = {
  subscribe(l: () => void) {
    tickers.add(l);
    tickTimer ??= setInterval(() => {
      nowCache = Date.now();
      tickers.forEach((t) => t());
    }, 500);
    return () => {
      tickers.delete(l);
      if (!tickers.size) {
        clearInterval(tickTimer);
        tickTimer = undefined;
      }
    };
  },
  get: () => (nowCache ||= Date.now()),
};

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.25].forEach((delay) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.45);
    });
  } catch {
    // No audio: the toast still shows.
  }
}

/** The server pushes "Focus done" / "Break over" at the end, so a locked phone still hears it.
 *  Best effort: offline, the on-screen timer and chime still work. */
function setAlarm(t: P.Timer | null, text: { title: string; body: string } | null) {
  const call =
    t && t.endsAt !== null && text
      ? api.request("put", "/api/pomodoro/alarm", {
          // A focus session also holds other reminders until it ends; a break doesn't.
          body: { fire_at: new Date(t.endsAt).toISOString(), kind: t.kind === "focus" ? "focus" : "break", ...text },
        })
      : api.request("delete", "/api/pomodoro/alarm");
  void call.catch(() => undefined);
}

/** If the page is awake but out of sight (another tab, desktop), show the end as a notification too. */
function notifyIfHidden(title: string, body: string) {
  if (document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  void navigator.serviceWorker?.ready
    .then((reg) => reg.showNotification(title, { body, tag: "focus-timer", icon: "/pwa-icon/192", badge: "/pwa-icon/192", data: { url: "/focus" } }))
    .catch(() => undefined);
}

const DEFAULTS = { focus_minutes: 25, short_break_minutes: 5, long_break_minutes: 15, sessions_before_long_break: 4 };

/**
 * The shared Pomodoro (SPEC 3.1, 7): one timer for the Today card and Focus mode.
 * Records each session when it ends (even after a reload) and suggests what's next.
 */
export function usePomodoro(today: IsoDate | null) {
  const queryClient = useQueryClient();
  const { data: profile } = useProfile();
  const settings = profile?.pomodoro ?? DEFAULTS;
  const minutesFor = (k: P.Kind) => (k === "focus" ? settings.focus_minutes : k === "short" ? settings.short_break_minutes : settings.long_break_minutes);
  const { timer, next, round } = useSyncExternalStore(store.subscribe, store.get, () => SERVER);
  const now = useSyncExternalStore(clockStore.subscribe, clockStore.get, () => 0);
  const focus = useFocusToday(today);
  const [picked, setPicked] = useState<{ round: number; kind: P.Kind } | null>(null);
  const kind = timer?.kind ?? (picked?.round === round ? picked.kind : next);
  const saving = useRef(false);

  // `focusedMin` is the time on the clock, so a pause never counts as focus.
  const record = async (t: P.Timer, completed: boolean, endedAt: string, focusedMin: number) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await api.request("post", "/api/pomodoro/sessions", {
        body: {
          kind: t.kind,
          todo_id: t.todoId,
          goal_id: t.goalId,
          started_at: new Date(t.startedAt).toISOString(),
          ended_at: endedAt,
          planned_min: t.plannedMin,
          focused_min: focusedMin,
          completed,
        },
      });
      await Promise.all(["pomodoro", "progress", "todos", "goals", "today", "plan"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't save the session", "error");
    } finally {
      saving.current = false;
    }
  };

  // When the clock reaches zero, record the session and suggest what's next.
  useEffect(() => {
    if (!timer || !now || !P.finished(timer, now)) return;
    const done = timer;
    const after = P.nextKind(done.kind, focus.count + (done.kind === "focus" ? 1 : 0), settings.sessions_before_long_break);
    store.set({ timer: null, next: after, round: round + 1 });
    chime();
    toast(done.kind === "focus" ? `Focus done · time for a ${after === "long" ? "long" : "short"} break` : "Break over · ready to focus?");
    const text = P.alarmFor(done, after, minutesFor(after));
    notifyIfHidden(text.title, text.body);
    setAlarm(null, null); // seen here; the server's push (same tag) would only replace this one
    void record(done, true, new Date(done.endsAt ?? now).toISOString(), done.plannedMin);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run when the clock crosses zero
  }, [timer, now]);

  /** What the push will say when `t` ends: after focus, the break that comes next. */
  const alarmText = (t: P.Timer) => {
    const after = P.nextKind(t.kind, focus.count + (t.kind === "focus" ? 1 : 0), settings.sessions_before_long_break);
    return P.alarmFor(t, after, minutesFor(after));
  };

  const left = timer ? P.remainingMs(timer, now || timer.startedAt) : minutesFor(kind) * 60_000;
  const total = (timer?.plannedMin ?? minutesFor(kind)) * 60_000;

  return {
    timer,
    kind,
    left,
    total,
    focus,
    settings,
    setKind: (k: P.Kind) => setPicked({ round, kind: k }),
    /** Start a session of `k` (the selected kind by default), tied to a to-do when focusing. */
    start(todoId: string | null, goalId: string | null, k: P.Kind = kind) {
      const focusing = k === "focus";
      const t = P.start(k, minutesFor(k), Date.now(), focusing ? todoId : null, focusing ? goalId : null);
      store.set({ timer: t });
      setAlarm(t, alarmText(t));
    },
    pause() {
      if (!timer) return;
      store.set({ timer: P.pause(timer, Date.now()) });
      setAlarm(null, null);
    },
    resume() {
      if (!timer) return;
      const t = P.resume(timer, Date.now());
      store.set({ timer: t });
      setAlarm(t, alarmText(t));
    },
    /** Stop now; a focus session of a minute or more still counts, as unfinished. */
    reset() {
      const stoppedAt = Date.now();
      const spent = timer ? P.spentMinutes(timer, stoppedAt) : 0;
      if (timer && timer.kind === "focus" && spent >= 1) void record(timer, false, new Date(stoppedAt).toISOString(), spent);
      store.set({ timer: null });
      setAlarm(null, null);
    },
  };
}
