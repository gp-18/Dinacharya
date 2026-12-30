"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { DateField } from "@/components/ui/date-field";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { toast } from "@/components/ui/toast";
import type { Goal, GoalUpdate } from "@/lib/api";
import { useAddStep, useDeleteGoal, useDeleteStep, useLogProgress, useSaveGoal, useUpdateStep } from "@/lib/api/goals";
import { formatAmount, formatDay, type IsoDate, periodLabel } from "@/lib/format";
import { monthProgress, planStart } from "@/lib/goal-tree";
import { progressText, weeksText } from "@/lib/goals";

import { LEVEL_STYLE } from "./level";

type Props = { goal: Goal | null; onClose: () => void; today: IsoDate };

/** Edit a goal: its words, how it's counted, its tasks and logs. New goals are typed into the tree on Plans. */
export function GoalDialog({ goal, onClose, today }: Props) {
  return (
    <Dialog
      open={goal !== null}
      onClose={onClose}
      title={goal ? `${LEVEL_NAME[goal.period]} goal` : "Goal"}
      aside={goal && <span className={`chip ${LEVEL_STYLE[goal.period].chip}`}>{periodLabel(goal.period, goal.period_start, today)}</span>}
    >
      {goal && (
        <>
          <GoalForm key={goal.id} goal={goal} onDone={onClose} />
          <GoalExtras goal={goal} onDeleted={onClose} />
        </>
      )}
    </Dialog>
  );
}

const LEVEL_NAME = { month: "Monthly", week: "Weekly", day: "Daily" } as const;

const MODES: { value: Goal["progress_mode"]; label: string; hint: string }[] = [
  { value: "tasks", label: "Its weeks", hint: "Moves when you finish a week or a task" },
  { value: "target", label: "A number", hint: "40 hours, 60 problems, ₹10,000" },
  { value: "manual", label: "I’ll set it", hint: "Move a slider yourself" },
];

function GoalForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const monthly = goal.period === "month";
  const [title, setTitle] = useState(goal.title);
  const [start, setStart] = useState<IsoDate>(goal.period_start);
  const [mode, setMode] = useState<Goal["progress_mode"]>(goal.progress_mode);
  const [target, setTarget] = useState(goal.target_value?.toString() ?? "");
  const [unit, setUnit] = useState(goal.unit ?? "");
  const [manual, setManual] = useState(goal.manual_progress);
  const [status, setStatus] = useState<Goal["status"]>(goal.status);
  const save = useSaveGoal();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = mode === "target" ? Number(target) : null;
    const body: GoalUpdate = { title: title.trim(), unit: mode === "target" ? unit.trim() || null : null, status, manual_progress: manual };
    // These share the number out again, so they're only sent when they change.
    if (mode !== goal.progress_mode) body.progress_mode = mode;
    if (amount !== goal.target_value) body.target_value = amount;
    if (start !== goal.period_start) body.period_start = start;
    save.mutate(
      { id: goal.id, body },
      {
        onSuccess: () => {
          toast("Goal saved");
          onDone();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Goal">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} required />
      </Field>

      {monthly && (
        <>
          <Field label="Month">
            <DateField by="month" value={start.slice(0, 7)} onChange={(v) => v && setStart(`${v}-01`)} required />
          </Field>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium text-ink-2">Progress comes from</legend>
            <Segmented name="mode" options={MODES} value={mode} onChange={setMode} />
            <span className="text-xs text-muted">{MODES.find((m) => m.value === mode)?.hint}</span>
          </fieldset>
        </>
      )}

      {mode === "target" && (
        <div className="grid grid-cols-[1fr_1fr] gap-4">
          <Field label={monthly ? "How many in the month" : "How many"}>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="any"
              className="field"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="40"
              required
            />
          </Field>
          <Field label="Of what">
            <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="h, problems, ₹" maxLength={30} />
          </Field>
        </div>
      )}

      {monthly && mode === "manual" && (
        <Field label={`Progress: ${manual}%`}>
          <Slider min={0} max={100} step={5} value={manual} onChange={setManual} />
        </Field>
      )}

      <Field label="Status">
        <Select value={status} onChange={(v) => setStatus(v as Goal["status"])}>
          <option value="active">Active</option>
          <option value="done">Done</option>
          <option value="dropped">Dropped</option>
        </Select>
      </Field>

      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <button type="submit" className="btn btn-primary self-end" disabled={save.isPending || !title.trim()}>
        {save.isPending ? "Saving…" : "Save goal"}
      </button>
    </form>
  );
}

/** Tasks, progress logging and delete: only for a goal that exists. */
function GoalExtras({ goal, onDeleted }: { goal: Goal; onDeleted: () => void }) {
  const weeks = weeksText(goal);
  // A weekly goal without a number is simply finished or not: its status says so.
  const counted = goal.period === "month" || goal.progress_mode !== "manual";
  return (
    <div className="flex flex-col gap-5 border-t border-border pt-4">
      {counted && (
        <div>
          <div className="flex items-baseline justify-between">
            <h3 className="eyebrow text-muted">Progress</h3>
            <span className="text-xs text-muted">{goal.period === "month" ? monthProgress(goal) : progressText(goal)}</span>
          </div>
          <div className="mt-2">
            <ProgressBar percent={goal.progress.percent} fill={LEVEL_STYLE[goal.period].fill} label={`${goal.title} progress`} />
          </div>
          {weeks && <p className="mt-1.5 text-xs text-muted">{weeks}</p>}
          {goal.progress_mode === "target" && <LogForm goal={goal} />}
        </div>
      )}
      <Steps goal={goal} />
      <DeleteGoal goal={goal} onDeleted={onDeleted} />
    </div>
  );
}

function LogForm({ goal }: { goal: Goal }) {
  const [value, setValue] = useState("");
  const log = useLogProgress();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(value);
    if (!amount) return;
    log.mutate(
      { goal, value: amount },
      {
        onSuccess: () => {
          toast(`Logged ${formatAmount(amount, goal.unit)}`);
          setValue("");
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };
  return (
    <form onSubmit={submit} className="mt-3 flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Amount to log{goal.unit ? ` in ${goal.unit}` : ""}</span>
        <input
          type="number"
          inputMode="decimal"
          step="any"
          className="field"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={`Add progress${goal.unit ? ` (${goal.unit})` : ""}`}
        />
      </label>
      <button type="submit" className="btn btn-ghost" disabled={!Number(value) || log.isPending}>
        Log
      </button>
    </form>
  );
}

function Steps({ goal }: { goal: Goal }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const add = useAddStep();
  const update = useUpdateStep();
  const remove = useDeleteStep();
  const onError = (error: Error) => toast(error.message, "error");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    add.mutate(
      { goalId: goal.id, title: title.trim(), plannedDate: date || null },
      {
        onSuccess: () => {
          setTitle("");
          setDate("");
        },
        onError,
      },
    );
  };

  return (
    <div>
      <h3 className="eyebrow text-muted">Tasks</h3>
      <p className="mt-1 text-xs text-muted">Give one a day and it waits there until you pick it. Without one, any day can take it.</p>
      <ul className="mt-1">
        {goal.steps.map((step) => (
          <li key={step.id} className="flex items-center gap-1 border-t border-border first:border-t-0">
            <CheckButton
              checked={step.done}
              label={`${step.done ? "Untick" : "Tick"} ${step.title}`}
              onToggle={() => update.mutate({ goalId: goal.id, stepId: step.id, done: !step.done }, { onError })}
            />
            <span className={`min-w-0 flex-1 py-2.5 text-sm ${step.done ? "text-muted line-through" : ""}`}>{step.title}</span>
            {step.planned_date && <span className="ml-2 shrink-0 text-xs whitespace-nowrap text-muted">{formatDay(step.planned_date)}</span>}
            <button
              type="button"
              onClick={() => remove.mutate({ goalId: goal.id, stepId: step.id }, { onError })}
              aria-label={`Delete ${step.title}`}
              className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-danger"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="mt-2 flex flex-wrap gap-2">
        <label className="min-w-[180px] flex-[2]">
          <span className="sr-only">New task</span>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task" maxLength={300} />
        </label>
        <label className="min-w-[140px] flex-1">
          <span className="sr-only">Its day (optional)</span>
          <DateField
            value={date}
            min={goal.period === "month" ? planStart(goal.period_start) : goal.period_start}
            max={goal.period_end}
            onChange={setDate}
          />
        </label>
        <button type="submit" className="btn btn-ghost" disabled={!title.trim() || add.isPending}>
          Add
        </button>
      </form>
    </div>
  );
}

function DeleteGoal({ goal, onDeleted }: { goal: Goal; onDeleted: () => void }) {
  const [armed, setArmed] = useState(false);
  const remove = useDeleteGoal();
  return (
    <button
      type="button"
      className="btn self-start px-3 text-danger hover:bg-tint-peach"
      disabled={remove.isPending}
      onBlur={() => setArmed(false)}
      onClick={() =>
        armed
          ? remove.mutate(goal.id, {
              onSuccess: () => {
                toast("Goal deleted");
                onDeleted();
              },
              onError: (error) => toast(error.message, "error"),
            })
          : setArmed(true)
      }
    >
      <Trash2 size={16} aria-hidden />
      {armed ? "Tap again to delete this goal" : "Delete goal"}
    </button>
  );
}


function Segmented<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 self-start rounded-full bg-surface-2 p-1">
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-11 cursor-pointer items-center rounded-full px-4 text-[13px] font-medium text-ink-2 has-[:checked]:bg-segment has-[:checked]:text-ink has-[:checked]:shadow-card has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
