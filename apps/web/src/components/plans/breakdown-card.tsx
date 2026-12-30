"use client";

import { RotateCcw } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Breakdown, DayCell, Goal, WeekCard } from "@/lib/api";
import { useSaveGoal } from "@/lib/api/goals";
import { useBreakdown, useReplan, useSetTarget } from "@/lib/api/plans";
import { formatAmount, formatDay, formatMonth, formatNumber, formatRange, type IsoDate, WEEKDAYS } from "@/lib/format";

import { BreakdownChart } from "./breakdown-chart";

const CELL: Record<DayCell["status"], string> = {
  hit: "bg-cell-hit text-cell-on-hit",
  partly: "bg-cell-partly text-cell-on-mark",
  missed: "bg-cell-missed text-cell-on-mark",
  today: "bg-cell-partly text-cell-on-mark ring-2 ring-ink ring-offset-1 ring-offset-surface",
  coming: "bg-cell-coming text-ink-2",
  off: "bg-transparent text-muted border border-dashed border-border",
};

const WEEK_STATUS: Record<WeekCard["status"], { text: string; tone: string }> = {
  hit: { text: "Hit", tone: "text-green-ink" },
  missed: { text: "Missed", tone: "text-danger" },
  in_progress: { text: "In progress", tone: "text-blue-ink" },
  coming: { text: "Coming up", tone: "text-muted" },
};

type Editing = { level: "week" | "day"; date: IsoDate; value: number; label: string } | null;

/** Goal breakdown (SPEC 3.4): a number goal day by day, editable, with re-plan and the chart. */
export function BreakdownCard({ goals, today }: { goals: Goal[]; today: IsoDate }) {
  const candidates = goals.filter((g) => g.progress_mode === "target" && g.period !== "day" && g.status !== "dropped");
  const [picked, setPicked] = useState<string | null>(null);
  const goalId = candidates.some((g) => g.id === picked) ? picked : (candidates[0]?.id ?? null);
  const { data, isPending, isError } = useBreakdown(goalId);

  if (!candidates.length) return null;

  return (
    <section className="card" aria-labelledby="breakdown-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="breakdown-heading" className="heading text-[25px]">
            Numbers, day by day
          </h2>
          <p className="text-[12.5px] text-muted">How a goal with a number is shared out over its weeks and days, and how it’s going.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Goal">
          {candidates.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === goalId}
              onClick={() => setPicked(g.id)}
              className={`min-h-11 rounded-full px-3.5 text-[12.5px] font-medium ${
                g.id === goalId ? "bg-inverse text-on-inverse" : "bg-surface-2 text-ink-2 hover:text-ink"
              }`}
            >
              {g.title.length > 28 ? `${g.title.slice(0, 26)}…` : g.title}
            </button>
          ))}
        </div>
      </div>

      {isError ? (
        <p className="mt-4 text-sm text-danger">Couldn’t load the breakdown. Try reloading.</p>
      ) : isPending || !data ? (
        <div className="mt-4 h-80 animate-pulse rounded-[16px] bg-surface-2" aria-hidden />
      ) : (
        <BreakdownBody key={data.goal_id} data={data} goal={candidates.find((g) => g.id === data.goal_id)!} today={today} />
      )}
    </section>
  );
}

function BreakdownBody({ data, goal, today }: { data: Breakdown; goal: Goal; today: IsoDate }) {
  const [editing, setEditing] = useState<Editing>(null);
  const replan = useReplan();
  const saveGoal = useSaveGoal();
  const amount = (v: number) => formatAmount(v, data.unit);
  const pct = (v: number) => (data.target ? Math.min(100, Math.round((v / data.target) * 100)) : 0);
  const gap = data.done - data.expected;
  const behind = gap < 0 && today <= data.period_end;

  const toggleDay = (day: number) => {
    const next = data.work_days.includes(day) ? data.work_days.filter((d) => d !== day) : [...data.work_days, day];
    if (!next.length) return toast("Keep at least one working day", "error");
    saveGoal.mutate(
      { id: goal.id, body: { work_days: next.sort() } },
      { onError: (error) => toast(error.message, "error") },
    );
  };

  return (
    <>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow text-violet-ink">
            {goal.period === "week" ? `Weekly goal · ${formatRange(data.period_start, data.period_end)}` : `${formatMonth(goal.period_start)} goal`}
          </p>
          <p className="mt-1 text-[16px] font-semibold">{data.title}</p>
        </div>
        <dl className="flex gap-4 sm:text-right md:gap-6">
          <Stat label={`${goal.period === "week" ? "week" : "month"} target`} value={amount(data.target)} />
          <Stat label="done so far" value={amount(data.done)} />
          <Stat
            label="vs plan to date"
            value={`${gap >= 0 ? "+" : "−"}${amount(Math.abs(gap))}`}
            tone={gap >= 0 ? "text-green-ink" : "text-danger"}
          />
        </dl>
      </div>

      <div className="relative mt-3">
        <div
          className="h-2.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label={`${data.title}: ${pct(data.done)}% done, plan says ${pct(data.expected)}% by today`}
          aria-valuenow={pct(data.done)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="grow h-full rounded-full bg-violet" style={{ width: `${pct(data.done)}%` }} />
        </div>
        <span aria-hidden className="absolute -top-1 h-[18px] w-[3px] rounded-full bg-ink" style={{ left: `calc(${pct(data.expected)}% - 1px)` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-muted">
        <span>{pct(data.done)}% done</span>
        <span>Line = where the plan says you should be today ({pct(data.expected)}%)</span>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 max-md:w-full">
          <span className="text-[12.5px] text-ink-2">Working days</span>
          <div className="grid w-full max-w-[320px] grid-cols-7 gap-0.5 md:flex md:w-auto md:gap-1" role="group" aria-label="Working days">
            {WEEKDAYS.map(({ iso, name }) => (
              // Work days count from 0 = Monday.
              <button
                key={iso}
                type="button"
                aria-pressed={data.work_days.includes(iso - 1)}
                aria-label={name}
                disabled={saveGoal.isPending}
                onClick={() => toggleDay(iso - 1)}
                className={`grid h-11 place-items-center rounded-full text-[12.5px] font-semibold md:size-9 ${
                  data.work_days.includes(iso - 1) ? "bg-primary text-on-primary" : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {name[0]}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`btn ${behind ? "btn-primary" : "btn-ghost"}`}
          disabled={replan.isPending || today > data.period_end}
          onClick={() =>
            replan.mutate(goal.id, {
              onSuccess: () => toast("Re-planned: what’s left is spread over the days ahead"),
              onError: (error) => toast(error.message, "error"),
            })
          }
        >
          <RotateCcw size={16} aria-hidden />
          Re-plan
        </button>
      </div>

      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
        {data.weeks.map((week) => {
          const status = WEEK_STATUS[week.status];
          return (
            <div
              key={week.start}
              className={`rounded-[16px] border p-3.5 ${week.status === "in_progress" ? "border-primary/40 bg-tint-sky/40" : "border-border"}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold">{formatRange(week.start, week.end)}</h3>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  className="-ml-1.5 min-h-11 rounded-[10px] px-1.5 text-ink-2 hover:bg-surface-2"
                  onClick={() =>
                    setEditing({ level: "week", date: week.start, value: week.target, label: formatRange(week.start, week.end) })
                  }
                >
                  Target <b className="text-ink">{amount(week.target)}</b>
                </button>
                <span className={`font-medium ${status.tone}`}>
                  {status.text}
                  {week.status !== "coming" && ` · ${formatNumber(week.done)}`}
                </span>
              </div>
              <ul className={`mt-2 grid gap-1 ${week.days.some((c) => cellText(c).length > 5) ? "" : "max-md:grid-cols-7"} grid-cols-[repeat(auto-fill,minmax(46px,1fr))]`}>
                {week.days.map((cell) => (
                  <li key={cell.date}>
                    <button
                      type="button"
                      onClick={() => setEditing({ level: "day", date: cell.date, value: cell.target ?? 0, label: formatDay(cell.date) })}
                      className={`flex min-h-11 w-full flex-col items-center justify-center rounded-[8px] px-0.5 py-1 text-[11px] leading-tight ${CELL[cell.status]}`}
                    >
                      <span className="text-center font-medium md:whitespace-nowrap">
                        {formatDay(cell.date).split(" ")[0]} <span className="max-md:block">{formatDay(cell.date).split(" ")[1]}</span>
                      </span>
                      <span className="tabular-nums">{cellText(cell)}</span>
                      <span className="sr-only">{cell.status === "coming" || cell.status === "off" ? "planned" : "done of planned"}. Edit target</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <ul className="mt-3 mb-5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[11.5px] text-ink-2" aria-label="Legend">
        <Legend className="bg-cell-hit">Hit the day’s target</Legend>
        <Legend className="bg-cell-partly">Partly</Legend>
        <Legend className="bg-cell-missed">Missed</Legend>
        <Legend className="bg-cell-coming">Coming up</Legend>
        <li>Each cell shows done / planned; tap one to change it</li>
      </ul>

      <BreakdownChart breakdown={data} today={today} />

      <TargetDialog goalId={goal.id} unit={data.unit} editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

/** A day's numbers: "0/2" done of planned, or what's planned when it's still ahead. */
function cellText(cell: { status: string; done: number; target: number | null }): string {
  if (cell.status !== "coming" && cell.status !== "off") return `${formatNumber(cell.done)}/${formatNumber(cell.target ?? 0)}`;
  return cell.target === null ? "off" : formatNumber(cell.target);
}

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <dd className={`heading text-[20px] leading-none whitespace-nowrap md:text-[26px] ${tone}`}>{value}</dd>
      <dt className="mt-1 text-[11.5px] text-muted">{label}</dt>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <i aria-hidden className={`size-3 rounded-[3px] ${className}`} />
      {children}
    </li>
  );
}

function TargetDialog({ goalId, unit, editing, onClose }: { goalId: string; unit: string | null; editing: Editing; onClose: () => void }) {
  return (
    <Dialog open={editing !== null} onClose={onClose} title={editing?.level === "week" ? "Week target" : "Day target"}>
      {editing && <TargetForm key={`${editing.level}${editing.date}`} goalId={goalId} unit={unit} editing={editing} onDone={onClose} />}
    </Dialog>
  );
}

function TargetForm({ goalId, unit, editing, onDone }: { goalId: string; unit: string | null; editing: NonNullable<Editing>; onDone: () => void }) {
  const [value, setValue] = useState(String(editing.value));
  const save = useSetTarget();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ goalId, level: editing.level, date: editing.date, value: Number(value) }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-ink-2">
        {editing.label}.{" "}
        {editing.level === "week"
          ? "The new target is shared out over the week’s working days from today on; past days keep theirs."
          : "Its week’s target follows. Set 0 to take the day off."}
      </p>
      <Field label={unit ? `Target (${unit})` : "Target"}>
        <input className="field" type="number" inputMode="decimal" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus data-autofocus />
      </Field>
      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || value === "" || Number(value) < 0}>
        Save target
      </button>
    </form>
  );
}
