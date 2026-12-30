"use client";

import { type FormEvent, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { DateField } from "@/components/ui/date-field";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { TimeField } from "@/components/ui/time-field";
import { toast } from "@/components/ui/toast";
import type { Habit, HabitCreate } from "@/lib/api";
import { useDeleteHabit, useSaveHabit } from "@/lib/api/habits";
import { formatDay, minutesBefore, weekdayList, WEEKDAYS } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { HABIT_COLORS, nextDay } from "@/lib/wellbeing";

type Color = keyof typeof HABIT_COLORS;

const SOURCES: { value: NonNullable<HabitCreate["source"]>; label: string }[] = [
  { value: "manual", label: "I tick it myself" },
  { value: "shloka", label: "When today's shloka is marked read" },
  { value: "journal", label: "When the journal is written" },
  { value: "workout", label: "When today's workout is done" },
  { value: "reading", label: "When reading pages are logged" },
  { value: "manifest", label: "When today's 3-6-9 is complete" },
];

type Props = { habit: Habit | null; open: boolean; onClose: () => void };

/** New or edit habit (SPEC 3.8): frequency, count target, colour, reminder, auto-tick. */
export function HabitForm({ habit, open, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={habit ? "Edit habit" : "New habit"}>
      <Form key={habit?.id ?? "new"} habit={habit} onClose={onClose} />
    </Dialog>
  );
}

function Form({ habit, onClose }: { habit: Habit | null; onClose: () => void }) {
  const save = useSaveHabit();
  const remove = useDeleteHabit();
  const [name, setName] = useState(habit?.name ?? "");
  const [color, setColor] = useState<Color>(habit?.color ?? "violet");
  const [frequency, setFrequency] = useState<NonNullable<HabitCreate["frequency"]>>(habit?.frequency ?? "daily");
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? []);
  const [startDate, setStartDate] = useState(habit?.start_date ?? "");
  const [times, setTimes] = useState(habit?.times_per_week ?? 3);
  const [target, setTarget] = useState(habit?.target_count ?? 1);
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [remind, setRemind] = useState(habit?.remind_at?.slice(0, 5) ?? "");
  const [source, setSource] = useState<NonNullable<HabitCreate["source"]>>(habit?.source ?? "manual");

  const today = useToday();
  const start = startDate || today || "";
  const noDays = frequency === "weekdays" && weekdays.length === 0;
  const first = start && today && !noDays ? nextDay({ frequency, weekdays, start_date: start }, today) : null;
  const from = first && (first === today ? "from today" : `first on ${formatDay(first)}`);
  const only = weekdays.length === 1 ? `${WEEKDAYS.find((d) => d.iso === weekdays[0])!.name}s` : weekdayList(weekdays);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: HabitCreate = {
      name: name.trim(),
      color,
      frequency,
      weekdays: frequency === "weekdays" ? weekdays : [],
      times_per_week: times,
      target_count: target,
      unit: unit.trim() || null,
      remind_at: remind || null,
      source,
      start_date: start || undefined,
    };
    save.mutate(
      { id: habit?.id ?? null, body },
      {
        onSuccess: () => {
          toast(habit ? "Habit saved" : "Habit added");
          onClose();
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus data-autofocus placeholder="Read 20 pages" />
      </Field>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Colour</legend>
        <div className="flex gap-2">
          {(Object.keys(HABIT_COLORS) as Color[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={`grid size-11 place-items-center rounded-full ${color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
            >
              <span className={`size-7 rounded-full ${HABIT_COLORS[c].bg}`} />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">How often</legend>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["daily", "Every day"],
              ["weekdays", "Chosen days"],
              ["weekly_count", "Times a week"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={frequency === value}
              onClick={() => setFrequency(value)}
              className={`chip min-h-10 px-4 ${frequency === value ? "bg-ink text-surface" : "bg-surface-2 text-ink-2"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {frequency === "weekdays" && (
          <div className="mt-2 grid grid-cols-7 gap-0.5 sm:flex sm:gap-1.5" role="group" aria-label="Days">
            {WEEKDAYS.map((d) => {
              const on = weekdays.includes(d.iso);
              return (
                <button
                  key={d.iso}
                  type="button"
                  title={d.name}
                  aria-pressed={on}
                  onClick={() => setWeekdays(on ? weekdays.filter((x) => x !== d.iso) : [...weekdays, d.iso].sort())}
                  className={`grid h-11 place-items-center rounded-full text-[13px] sm:w-11 font-medium ${on ? "bg-primary text-on-primary" : "bg-surface-2 text-ink-2"}`}
                >
                  {d.short.slice(0, 2)}
                </button>
              );
            })}
          </div>
        )}
        {frequency === "weekly_count" && (
          <label className="mt-2 flex items-center gap-2 text-sm text-ink-2">
            <input type="number" min={1} max={7} value={times} onChange={(e) => setTimes(Number(e.target.value))} className="field w-20" />
            times a week
          </label>
        )}
      </fieldset>

      <div>
        <Field label="Starts on">
          <DateField value={start} onChange={setStartDate} required />
        </Field>
        <p className="mt-1.5 text-[12.5px] text-muted" aria-live="polite">
          {noDays
            ? "Pick at least one day above."
            : first && `Shows ${frequency === "weekdays" && weekdays.length < 7 ? `only on ${only}` : "every day"}, ${from}.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Each day, at least">
          <input type="number" min={1} max={100} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="field" />
        </Field>
        <Field label="Unit (optional)">
          <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} className="field" placeholder="glasses" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Reminder time (optional)">
          <TimeField value={remind} onChange={setRemind} />
        </Field>
        <Field label="Ticks itself">
          <Select value={source} onChange={(v) => setSource(v as NonNullable<HabitCreate["source"]>)}>
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {remind && <p className="-mt-2 text-[12px] text-muted">You’ll get a ping 10 minutes before, at {minutesBefore(remind)}, on days it’s still open.</p>}

      <div className="flex flex-wrap justify-between gap-2 pt-1">
        {habit ? (
          <button
            type="button"
            className="btn btn-ghost text-danger"
            onClick={async () =>
              (await confirm({ title: `Delete “${habit.name}”?`, body: "All its check-ins go with it.", action: "Delete" })) &&
              remove.mutate(habit.id, { onSuccess: onClose, onError: (e) => toast(e.message, "error") })
            }
          >
            Delete
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={save.isPending || !name.trim() || noDays}>
          {habit ? "Save" : "Add habit"}
        </button>
      </div>
    </form>
  );
}
