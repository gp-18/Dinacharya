"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import type { Exercise, HealthDay } from "@/lib/api";
import { useAddSelfCare, useArchiveSelfCare, useTickSelfCare, useWriteHealth, useWriteWorkout } from "@/lib/api/health";
import { formatNumber, formatTime } from "@/lib/format";
import { cups, hoursText } from "@/lib/wellbeing";

const fail = (e: Error) => toast(e.message, "error");

export function WaterCard({ day }: { day: HealthDay }) {
  const write = useWriteHealth();
  const set = (water: number) => write.mutate({ date: day.date, body: { water: Math.max(0, water) } }, { onError: fail });
  return (
    <section className="card bg-tint-sky" aria-labelledby="water-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="water-h" className="heading text-[25px]">
          Water
        </h2>
        <span className="text-[13px] font-semibold text-blue-ink">
          {day.water} of {day.targets.water} glasses
        </span>
      </div>
      <ol className="my-4 flex flex-wrap gap-1.5" aria-label={`${day.water} of ${day.targets.water} glasses`}>
        {cups(day.water, day.targets.water).map((full, i) => (
          <li key={i} className={`h-10 w-7 sm:w-8 rounded-b-xl rounded-t-md border-2 border-primary ${full ? "pop bg-primary" : "bg-surface"}`} />
        ))}
      </ol>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={() => set(day.water + 1)}>
          Add a glass
        </button>
        <button type="button" className="btn btn-ghost bg-surface" disabled={day.water === 0} onClick={() => set(day.water - 1)}>
          Undo
        </button>
      </div>
      <p className="mt-3 text-[12px] text-ink-2">Reminders at 11, 2, 5 and 8 if you’re behind</p>
    </section>
  );
}

export function StepsCard({ day }: { day: HealthDay }) {
  const write = useWriteHealth();
  const [value, setValue] = useState(day.steps ? String(day.steps) : "");
  const pct = day.targets.steps ? Math.min(day.steps / day.targets.steps, 1) : 0;
  const r = 44;
  const circ = 2 * Math.PI * r;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    write.mutate({ date: day.date, body: { steps: Number(value) || 0 } }, { onSuccess: () => toast("Steps saved"), onError: fail });
  };
  return (
    <section className="card" aria-labelledby="steps-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="steps-h" className="heading text-[25px]">
          Steps
        </h2>
        <span className="chip bg-tint-sage text-green-ink">{Math.round(pct * 100)}%</span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <svg viewBox="0 0 104 104" className="size-28 shrink-0 -rotate-90" role="img" aria-label={`${day.steps} of ${day.targets.steps} steps`}>
          <circle cx="52" cy="52" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="9" />
          <circle cx="52" cy="52" r={r} fill="none" stroke="var(--accent-green)" strokeWidth="9" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} className="transition-[stroke-dashoffset] duration-700" />
        </svg>
        <div>
          <p className="heading text-[30px] leading-none text-ink">{formatNumber(day.steps)}</p>
          <p className="text-[12px] text-muted">of {formatNumber(day.targets.steps)}</p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <label className="sr-only" htmlFor="steps-input">
          Steps today
        </label>
        <input id="steps-input" type="number" min={0} max={200000} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Steps today" className="field min-w-0 flex-1" />
        <button type="submit" className="btn btn-ghost">
          Save
        </button>
      </form>
    </section>
  );
}

export function SleepCard({ day }: { day: HealthDay }) {
  const write = useWriteHealth();
  const [value, setValue] = useState(day.sleep_hours === null ? "" : String(day.sleep_hours));
  const max = Math.max(9, ...day.sleep_week.map((n) => n.hours ?? 0));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const hours = value === "" ? null : Math.round(Number(value) * 10) / 10;
    write.mutate({ date: day.date, body: { sleep_hours: hours } }, { onSuccess: () => toast("Sleep saved"), onError: fail });
  };
  return (
    <section className="card" aria-labelledby="sleep-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="sleep-h" className="heading text-[25px]">
          Sleep
        </h2>
        <span className="text-[12px] text-muted">{hoursText(day.sleep_hours)} last night</span>
      </div>
      <ol className="mt-3 flex h-32 items-end gap-2" aria-label="Sleep for the last 7 nights">
        {day.sleep_week.map((n) => (
          <li key={n.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10.5px] text-muted">{n.hours === null ? "" : `${n.hours}h`}</span>
            <span
              className={`grow-y w-full max-w-8 rounded-md ${n.hours === null ? "bg-surface-2" : (n.hours ?? 0) >= day.targets.sleep_hours ? "bg-violet" : "bg-tint-lavender"}`}
              style={{ height: `${n.hours === null ? 4 : (n.hours / max) * 100}%` }}
            />
            <span className="text-[10.5px] text-muted">
              {new Date(`${n.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}
            </span>
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <label className="sr-only" htmlFor="sleep-input">
          Hours slept last night
        </label>
        <input id="sleep-input" type="number" step="0.1" min={0} max={24} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Hours last night" className="field min-w-0 flex-1" />
        <button type="submit" className="btn btn-ghost">
          Save
        </button>
      </form>
      <p className="mt-2 text-[12px] text-muted">
        Goal {day.targets.sleep_hours} h · bedtime reminder 30 min before {formatTime(day.targets.bedtime)}
      </p>
    </section>
  );
}

export function WorkoutCard({ day }: { day: HealthDay }) {
  const write = useWriteWorkout();
  const [name, setName] = useState("");
  const workout = day.workout;
  const exercises: Exercise[] = workout?.exercises ?? [];
  const save = (list: Exercise[], title = workout?.title ?? "Workout") =>
    write.mutate({ date: day.date, body: { title, exercises: list } }, { onError: fail });
  const done = exercises.filter((e) => e.done).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const [n, detail = ""] = name.split("·").map((s) => s.trim());
    if (!n) return;
    save([...exercises, { name: n, detail, done: false }]);
    setName("");
  };

  return (
    <section className="card" aria-labelledby="workout-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="workout-h" className="heading text-[25px]">
          Today’s workout
        </h2>
        {workout && (
          <span className={`chip ${workout.done ? "bg-tint-sage text-green-ink" : "bg-tint-peach text-danger"}`}>
            {workout.done ? "Done" : `${done} of ${exercises.length}`}
          </span>
        )}
      </div>
      {exercises.length === 0 && day.last_exercises.length > 0 && (
        <button type="button" className="btn btn-ghost mt-3" onClick={() => save(day.last_exercises.map((e) => ({ ...e, done: false })))}>
          Start from last workout ({day.last_exercises.length} exercises)
        </button>
      )}
      <ul className="mt-2">
        {exercises.map((ex, i) => (
          <li key={`${ex.name}-${i}`} className="flex items-center gap-1 border-t border-border first:border-t-0">
            <CheckButton
              checked={ex.done}
              label={`${ex.name} done`}
              onToggle={() => save(exercises.map((e, j) => (j === i ? { ...e, done: !e.done } : e)))}
            />
            <span className={`min-w-0 flex-1 truncate text-[13.5px] ${ex.done ? "text-muted line-through" : "text-ink"}`}>
              {ex.name}
              {ex.detail && <span className="text-muted"> · {ex.detail}</span>}
            </span>
            <button
              type="button"
              aria-label={`Remove ${ex.name}`}
              onClick={() => save(exercises.filter((_, j) => j !== i))}
              className="grid size-9 place-items-center rounded-full text-muted hover:text-danger"
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-2 flex gap-2">
        <label className="sr-only" htmlFor="exercise-input">
          Add an exercise
        </label>
        <input id="exercise-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Push-ups · 3 x 12" className="field min-w-0 flex-1" />
        <button type="submit" className="btn btn-ghost" aria-label="Add exercise">
          <Plus size={15} aria-hidden />
        </button>
      </form>
      <p className="mt-2 text-[12px] text-muted">Ticking every exercise counts as a workout and ticks habits set to “workout”.</p>
    </section>
  );
}

export function SelfCareCard({ day }: { day: HealthDay }) {
  const tick = useTickSelfCare();
  const add = useAddSelfCare();
  const archive = useArchiveSelfCare();
  const [name, setName] = useState("");
  const done = day.self_care.filter((i) => i.done).length;
  return (
    <section className="card" aria-labelledby="selfcare-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="selfcare-h" className="heading text-[25px]">
          Self-care
        </h2>
        <span className="text-[12px] text-muted">
          {done} of {day.self_care.length} today
        </span>
      </div>
      <ul className="mt-2">
        {day.self_care.map((item) => (
          <li key={item.id} className="group flex items-center gap-1 border-t border-border first:border-t-0">
            <CheckButton checked={item.done} label={item.name} onToggle={() => tick.mutate({ id: item.id, date: day.date, done: !item.done }, { onError: fail })} />
            <span className={`min-w-0 flex-1 truncate text-[13.5px] ${item.done ? "text-muted line-through" : "text-ink"}`}>{item.name}</span>
            <button
              type="button"
              aria-label={`Remove ${item.name} from the list`}
              onClick={() => archive.mutate(item.id)}
              className="grid size-9 place-items-center rounded-full text-muted opacity-60 hover:text-danger group-hover:opacity-100"
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate(name.trim(), { onSuccess: () => setName(""), onError: fail });
        }}
        className="mt-2 flex gap-2"
      >
        <label className="sr-only" htmlFor="selfcare-input">
          Add to the checklist
        </label>
        <input id="selfcare-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Add to the checklist" className="field min-w-0 flex-1" />
        <button type="submit" className="btn btn-ghost" aria-label="Add item">
          <Plus size={15} aria-hidden />
        </button>
      </form>
    </section>
  );
}
