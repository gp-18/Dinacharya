"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Pause, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useFocusToday } from "@/lib/api/pomodoro";
import { useProfile } from "@/lib/api/profile";
import { useTodos } from "@/lib/api/todos";
import type { IsoDate } from "@/lib/format";
import * as P from "@/lib/pomodoro";

const LABEL: Record<P.Kind, string> = { focus: "Focus", short: "Short break", long: "Long break" };

// The timer lives in localStorage so it survives reloads and is shared by every tab.
// `next` is the suggested session after the last one ended; `round` counts endings.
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

const startAt = (kind: P.Kind, minutes: number, todoId: string | null, goalId: string | null) =>
  store.set({ timer: P.start(kind, minutes, Date.now(), todoId, goalId) });
const pauseNow = (t: P.Timer) => store.set({ timer: P.pause(t, Date.now()) });
const resumeNow = (t: P.Timer) => store.set({ timer: P.resume(t, Date.now()) });
const spentNow = (t: P.Timer) => P.spentMinutes(t, Date.now());
const isoNow = () => new Date().toISOString();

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

/** Today's Pomodoro (SPEC 3.1, 7): pick a to-do, run focus and breaks, sessions feed Progress. */
export function PomodoroCard({ today }: { today: IsoDate }) {
  const queryClient = useQueryClient();
  const { data: profile } = useProfile();
  const settings = profile?.pomodoro ?? { focus_minutes: 25, short_break_minutes: 5, long_break_minutes: 15, sessions_before_long_break: 4 };
  const minutesFor = (k: P.Kind) => (k === "focus" ? settings.focus_minutes : k === "short" ? settings.short_break_minutes : settings.long_break_minutes);
  const { timer, next, round } = useSyncExternalStore(store.subscribe, store.get, () => SERVER);
  const now = useSyncExternalStore(clockStore.subscribe, clockStore.get, () => 0);
  const todos = useTodos(today);
  const focus = useFocusToday(today);
  const [picked, setPicked] = useState<{ round: number; kind: P.Kind } | null>(null);
  const kind = picked?.round === round ? picked.kind : next;
  const setKind = (k: P.Kind) => setPicked({ round, kind: k });
  const [todoId, setTodoId] = useState<string>(timer?.todoId ?? "");
  const saving = useRef(false);

  const open = (todos.data?.items ?? []).filter((t) => !t.done);

  const record = async (t: P.Timer, completed: boolean, endedAt: string) => {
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
          completed,
        },
      });
      await Promise.all(["pomodoro", "progress", "todos", "goals", "today"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't save the session", "error");
    } finally {
      saving.current = false;
    }
  };

  // When the clock reaches zero (even after a reload), record the session and suggest what's next.
  useEffect(() => {
    if (!timer || !now || !P.finished(timer, now)) return;
    const done = timer;
    const after = P.nextKind(done.kind, focus.count + (done.kind === "focus" ? 1 : 0), settings.sessions_before_long_break);
    store.set({ timer: null, next: after, round: round + 1 });
    chime();
    toast(done.kind === "focus" ? `Focus done · time for a ${after === "long" ? "long" : "short"} break` : "Break over · ready to focus?");
    void record(done, true, new Date(done.endsAt ?? now).toISOString());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run when the clock crosses zero
  }, [timer, now]);

  const left = timer ? P.remainingMs(timer, now || timer.startedAt) : minutesFor(kind) * 60_000;
  const total = (timer?.plannedMin ?? minutesFor(kind)) * 60_000;
  const r = 64;
  const circ = 2 * Math.PI * r;

  const startTimer = () => {
    const todo = open.find((t) => t.id === todoId);
    startAt(kind, minutesFor(kind), kind === "focus" ? (todo?.id ?? null) : null, kind === "focus" ? (todo?.goal_id ?? null) : null);
  };

  const reset = () => {
    if (timer && timer.kind === "focus" && spentNow(timer) >= 1) void record(timer, false, isoNow());
    store.set({ timer: null });
  };

  return (
    <section className="card card-lift" aria-labelledby="pomo-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="pomo-h" className="heading text-[25px]">
          Pomodoro
        </h2>
        <span className="text-xs text-muted">
          {focus.count} today · {focus.minutes} min
        </span>
      </div>

      <div role="radiogroup" aria-label="Session" className="mt-3 flex gap-1 rounded-full bg-surface-2 p-1">
        {(["focus", "short", "long"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={(timer?.kind ?? kind) === k}
            disabled={timer !== null}
            onClick={() => setKind(k)}
            className={`min-h-9 flex-1 rounded-full text-[12.5px] font-medium ${(timer?.kind ?? kind) === k ? "bg-surface text-ink shadow-card" : "text-ink-2"}`}
          >
            {LABEL[k]}
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-4 grid size-40 place-items-center">
        <svg viewBox="0 0 150 150" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="75" cy="75" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="9" />
          <circle
            cx="75"
            cy="75"
            r={r}
            fill="none"
            stroke={(timer?.kind ?? kind) === "focus" ? "var(--primary)" : "var(--accent-green)"}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - left / total)}
          />
        </svg>
        <div className="text-center" role="timer" aria-live="off">
          <p className="font-mono text-[32px] font-medium text-ink tabular-nums">{P.clock(left)}</p>
          <p className="text-[11.5px] text-muted">{timer ? (P.running(timer) ? LABEL[timer.kind] : "Paused") : "Ready"}</p>
        </div>
      </div>

      {(timer?.kind ?? kind) === "focus" && (
        <label className="mt-3 block">
          <span className="sr-only">Working on</span>
          <select value={timer?.todoId ?? todoId} disabled={timer !== null} onChange={(e) => setTodoId(e.target.value)} className="field w-full text-[13px]">
            <option value="">No particular to-do</option>
            {open.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="mt-3 flex gap-2">
        {!timer ? (
          <button type="button" className="btn btn-primary flex-1" onClick={startTimer}>
            <Play size={15} aria-hidden /> Start
          </button>
        ) : P.running(timer) ? (
          <button type="button" className="btn btn-primary flex-1" onClick={() => pauseNow(timer)}>
            <Pause size={15} aria-hidden /> Pause
          </button>
        ) : (
          <button type="button" className="btn btn-primary flex-1" onClick={() => resumeNow(timer)}>
            <Play size={15} aria-hidden /> Resume
          </button>
        )}
        <button type="button" className="btn btn-ghost" disabled={!timer} onClick={reset} aria-label="Reset">
          <RotateCcw size={15} aria-hidden />
        </button>
      </div>
      <Link href="/focus" className="mt-3 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        Full-screen focus mode
      </Link>
    </section>
  );
}
