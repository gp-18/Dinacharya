"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Select } from "@/components/ui/select";
import { useTodos } from "@/lib/api/todos";
import type { IsoDate } from "@/lib/format";
import * as P from "@/lib/pomodoro";
import { LABEL, usePomodoro } from "@/lib/use-pomodoro";

/** Today's Pomodoro (SPEC 3.1, 7): pick a to-do, run focus and breaks, sessions feed Progress. */
export function PomodoroCard({ today }: { today: IsoDate }) {
  const pomo = usePomodoro(today);
  const { timer, kind, left, total, focus } = pomo;
  const todos = useTodos(today);
  const [todoId, setTodoId] = useState<string>(timer?.todoId ?? "");
  const open = (todos.data?.items ?? []).filter((t) => !t.done);
  const r = 64;
  const circ = 2 * Math.PI * r;

  const startTimer = () => {
    const todo = open.find((t) => t.id === todoId);
    pomo.start(todo?.id ?? null, todo?.goal_id ?? null);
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
            aria-checked={kind === k}
            disabled={timer !== null}
            onClick={() => pomo.setKind(k)}
            className={`min-h-9 flex-1 rounded-full text-[12.5px] font-medium ${kind === k ? "bg-segment text-ink shadow-card" : "text-ink-2"}`}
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
            stroke={kind === "focus" ? "var(--primary)" : "var(--accent-green)"}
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

      {kind === "focus" && (
        <label className="mt-3 block">
          <span className="sr-only">Working on</span>
          <Select value={timer?.todoId ?? todoId} disabled={timer !== null} onChange={setTodoId} className="field w-full text-[13px]">
            <option value="">No particular to-do</option>
            {open.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="mt-3 flex gap-2">
        {!timer ? (
          <button type="button" className="btn btn-primary flex-1" onClick={startTimer}>
            <Play size={15} aria-hidden /> Start
          </button>
        ) : P.running(timer) ? (
          <button type="button" className="btn btn-primary flex-1" onClick={pomo.pause}>
            <Pause size={15} aria-hidden /> Pause
          </button>
        ) : (
          <button type="button" className="btn btn-primary flex-1" onClick={pomo.resume}>
            <Play size={15} aria-hidden /> Resume
          </button>
        )}
        <button type="button" className="btn btn-ghost" disabled={!timer} onClick={pomo.reset} aria-label="Reset">
          <RotateCcw size={15} aria-hidden />
        </button>
      </div>
      <Link href="/focus" className="mt-3 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        Full-screen focus mode
      </Link>
    </section>
  );
}
