"use client";

import { ArrowLeft, BellOff, Coffee, Pause, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Select } from "@/components/ui/select";
import type { Todo } from "@/lib/api";
import { useTodos } from "@/lib/api/todos";
import { loadSound, playAmbient, saveSound, type Sound, SOUNDS } from "@/lib/ambient";
import { pickTask, sessionOf } from "@/lib/focus";
import { formatMinutes, type IsoDate } from "@/lib/format";
import { chainLabel } from "@/lib/goals";
import * as P from "@/lib/pomodoro";
import { currentSubscription, pushSupport } from "@/lib/push";
import { LABEL, usePomodoro } from "@/lib/use-pomodoro";
import { useToday } from "@/lib/use-today";
import { useWakeLock } from "@/lib/use-wake-lock";

import { DistractionNotes, StepsCard } from "./focus-side";

// Soft static stars: [left %, top %, size px, opacity].
const STARS = [
  [6, 12, 2, 0.5], [18, 70, 1.5, 0.35], [27, 22, 1, 0.4], [41, 88, 2, 0.3], [53, 8, 1.5, 0.45],
  [64, 64, 1, 0.35], [76, 18, 2, 0.4], [88, 80, 1.5, 0.5], [94, 40, 1, 0.3], [12, 46, 1, 0.3],
] as const;

const ghost = "btn border-nav-border bg-transparent text-on-navy hover:bg-nav-active";

/** Focus mode (SPEC 3.14): one task, a breathing timer ring, steps, sounds and distraction notes. */
export function FocusView() {
  const today = useToday();
  const wanted = useSearchParams().get("todo");
  const router = useRouter();
  const todos = useTodos(today);
  const items = todos.data?.items ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const pomo = usePomodoro(today);
  const { timer, kind, left, total, focus, settings } = pomo;
  const task = pickTask(items, chosen ?? timer?.todoId ?? wanted);
  const focusing = timer?.kind === "focus" && P.running(timer);
  const sound = useAmbient();

  const start = () => {
    if (timer) pomo.resume();
    else pomo.start(task?.id ?? null, task?.goal_id ?? null, "focus");
    sound.resumePreferred();
  };
  const takeBreak = () => {
    if (timer) pomo.reset();
    pomo.start(null, null, "short");
  };
  const pick = (id: string) => {
    setChosen(id);
    router.replace(`/focus?todo=${id}`, { scroll: false });
  };

  const session = sessionOf(focus.count, settings.sessions_before_long_break);
  const breathing = P.running(timer);
  useWakeLock(breathing); // the screen stays on while the timer runs

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy text-on-navy">
      {STARS.map(([x, y, size, opacity], i) => (
        <span
          key={i}
          aria-hidden
          className="twinkle pointer-events-none absolute rounded-full bg-on-navy"
          style={{ left: `${x}%`, top: `${y}%`, width: size, height: size, opacity, animationDelay: `${(i * 0.7) % 3.2}s` }}
        />
      ))}

      <div className="relative mx-auto flex min-h-full max-w-[1100px] flex-col px-4 py-5 md:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/today" className="inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3 text-sm text-nav-ink hover:text-on-navy">
            <ArrowLeft size={16} aria-hidden /> Leave focus mode
          </Link>
          {focusing && (
            <p className="flex items-center gap-2 text-[12.5px] text-nav-ink" role="status">
              <span aria-hidden className="size-2 rounded-full bg-on-navy-green" />
              Notifications paused until this block ends
            </p>
          )}
        </div>

        <div className="grid flex-1 items-center gap-8 py-6 md:grid-cols-[minmax(0,1fr)_340px] md:gap-10">
          <div className="flex flex-col items-center text-center">
            <p className="eyebrow text-nav-muted">
              {kind === "focus" ? `Focus · session ${session.n} of ${session.of}` : LABEL[kind]}
            </p>
            <TaskHeading task={task} today={today} />
            {items.filter((t) => !t.done).length > 1 && !timer && (
              <label className="mt-3">
                <span className="sr-only">Switch task</span>
                <Select
                  value={task?.id ?? ""}
                  onChange={pick}
                  className="min-h-11 max-w-[320px] rounded-full border border-nav-border bg-navy px-4 text-[13px] text-nav-ink"
                >
                  {items
                    .filter((t) => !t.done || t.id === task?.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </Select>
              </label>
            )}

            <Ring left={left} total={total} kind={kind} breathing={breathing} label={timer ? (P.running(timer) ? LABEL[timer.kind] : "Paused") : "Ready when you are"} />

            <div className="mt-8 flex flex-wrap justify-center gap-2.5">
              {timer && P.running(timer) ? (
                <button type="button" className="btn btn-primary min-w-[132px]" onClick={pomo.pause}>
                  <Pause size={15} aria-hidden /> Pause
                </button>
              ) : (
                <button type="button" className="btn btn-primary min-w-[132px]" onClick={start}>
                  <Play size={15} aria-hidden /> {timer ? "Resume" : "Start"}
                </button>
              )}
              <button type="button" className={ghost} onClick={pomo.reset} disabled={!timer}>
                <RotateCcw size={15} aria-hidden /> Reset
              </button>
              <button type="button" className={ghost} onClick={takeBreak} disabled={timer !== null && timer.kind !== "focus"}>
                <Coffee size={15} aria-hidden /> Take a break
              </button>
            </div>
            <AlarmHint />

            <div role="radiogroup" aria-label="Background sound" className="mt-5 flex flex-wrap justify-center gap-1.5">
              {SOUNDS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={sound.playing === s.value}
                  onClick={() => sound.choose(s.value)}
                  className={`min-h-11 rounded-full border px-4 text-[12.5px] font-medium transition-colors ${
                    sound.playing === s.value ? "border-on-navy bg-on-navy text-navy" : "border-nav-border text-nav-ink hover:bg-nav-active"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <aside className="flex flex-col gap-4" aria-label="Steps and notes">
            <StepsCard key={task?.id ?? "free"} todoId={task?.id ?? null} />
            <DistractionNotes />
            <p className="text-center text-[12.5px] text-nav-muted">
              Today: {focus.count} {focus.count === 1 ? "session" : "sessions"} · {formatMinutes(focus.minutes)} focused
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

function TaskHeading({ task, today }: { task: Todo | null; today: IsoDate | null }) {
  if (!task) {
    return (
      <>
        <h1 className="heading mt-2 text-[34px] leading-tight md:text-[44px]">Free focus</h1>
        <p className="mt-1.5 text-[13px] text-nav-muted">No to-do picked. The session still counts towards today’s focus time.</p>
      </>
    );
  }
  const chain = today ? chainLabel(task.chain, today) : null;
  const meta = [
    chain,
    task.est_minutes ? `estimate ${formatMinutes(task.est_minutes)}` : null,
    `${formatMinutes(task.actual_minutes)} logged so far`,
  ].filter(Boolean);
  return (
    <>
      <h1 className="heading mt-2 max-w-[640px] text-[34px] leading-tight break-words md:text-[44px]">{task.title}</h1>
      <p className="mt-1.5 text-[13px] text-nav-muted">{meta.join(" · ")}</p>
    </>
  );
}

function Ring({ left, total, kind, breathing, label }: { left: number; total: number; kind: P.Kind; breathing: boolean; label: string }) {
  const r = 118;
  const circ = 2 * Math.PI * r;
  const colour = kind === "focus" ? "var(--primary)" : "var(--on-navy-green)";
  return (
    <div className="relative mt-8 grid size-[200px] place-items-center md:size-[260px]">
      <span
        aria-hidden
        className="absolute -inset-4 rounded-full"
        style={{
          background: `radial-gradient(circle, color-mix(in srgb, ${colour} 30%, transparent) 55%, transparent 72%)`,
          animation: breathing ? "breathe 8s ease-in-out infinite" : undefined,
        }}
      />
      <svg viewBox="0 0 260 260" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="130" cy="130" r={r} fill="var(--navy)" stroke="var(--nav-pill)" strokeWidth="12" />
        <circle
          cx="130"
          cy="130"
          r={r}
          fill="none"
          stroke={colour}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - left / total)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <div className="relative text-center" role="timer" aria-live="off" aria-label={`${P.clock(left)} left`}>
        <p className="heading text-[56px] leading-none tabular-nums md:text-[72px]">{P.clock(left)}</p>
        <p className="mt-2 text-[12.5px] text-nav-muted">{label}</p>
      </div>
    </div>
  );
}

/** The background sound: plays on a click (browsers need one), remembered between visits. */
function useAmbient() {
  const [playing, setPlaying] = useState<Sound>("off");
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const play = (next: Sound) => {
    stop.current?.();
    stop.current = null;
    if (next !== "off") {
      try {
        stop.current = playAmbient(next);
      } catch {
        next = "off"; // No audio on this device.
      }
    }
    setPlaying(next);
  };
  return {
    playing,
    choose(next: Sound) {
      saveSound(next);
      play(next);
    },
    /** Starting a session brings back the sound you chose last time. */
    resumePreferred() {
      const preferred = loadSound();
      if (playing === "off" && preferred !== "off") play(preferred);
    },
  };
}

/** The end-of-session push needs notifications on this device; say so when they're off. */
function AlarmHint() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      const support = pushSupport();
      const subscribed = support === "ok" && (await currentSubscription()) !== null;
      if (live) setOff(!subscribed);
    })();
    return () => {
      live = false;
    };
  }, []);
  if (!off) return null;
  return (
    <p className="mt-4 max-w-[340px] text-[12.5px] text-nav-ink">
      <BellOff size={13} className="mr-1 inline align-[-2px]" aria-hidden />
      To get a ping when a session or break ends with your phone locked,{" "}
      <Link href="/settings" className="font-medium text-on-navy underline">
        turn on notifications
      </Link>
      .
    </p>
  );
}
