"use client";

import { CornerDownRight, Hash } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import type { Goal, MonthPlan } from "@/lib/api";
import { useSaveGoal } from "@/lib/api/goals";
import { useCarryGoals } from "@/lib/api/plans";
import { addMonths, formatMonth, type IsoDate } from "@/lib/format";
import { isFinished, monthGoals, monthProgress } from "@/lib/goal-tree";

import { PanelHeading } from "./parts";

const monthName = (iso: IsoDate) => formatMonth(iso).split(" ")[0];

/** "What do you want to achieve in January?": the month's goals and a line to add one. */
export function MonthPanel({ plan, today, onOpen }: { plan: MonthPlan; today: IsoDate; onOpen: (goal: Goal) => void }) {
  const goals = monthGoals(plan);
  const over = plan.end < today;
  const name = monthName(plan.month);
  return (
    <>
      <PanelHeading path={formatMonth(plan.month)}>{over ? `What you set out to do in ${name}` : `What do you want to achieve in ${name}?`}</PanelHeading>
      {goals.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => onOpen(g)} className="flex h-full w-full flex-col rounded-tile border border-border bg-surface-2 p-3.5 text-left transition-colors hover:border-primary">
                <span className="mb-3 text-[15px] leading-snug font-semibold text-ink">{g.title}</span>
                <span className="mt-auto block w-full">
                  <ProgressBar percent={g.progress.percent} fill={isFinished(g) ? "bg-green" : "bg-violet"} label={`${g.title} progress`} />
                </span>
                <span className="mt-1.5 text-[13px] text-ink-2 tabular-nums">{monthProgress(g)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!over && <AddGoal plan={plan} first={goals.length === 0} />}
      {over && goals.length === 0 && <p className="mt-3 text-sm text-ink-2">No goals were set for this month.</p>}
      {plan.start <= today && <CarryOver plan={plan} goals={goals} />}
    </>
  );
}

function AddGoal({ plan, first }: { plan: MonthPlan; first: boolean }) {
  const [title, setTitle] = useState("");
  const [counted, setCounted] = useState(false);
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState("");
  const save = useSaveGoal();
  const label = `${first ? "A" : "Another"} goal for ${monthName(plan.month)}`;
  const ready = title.trim() !== "" && (!counted || Number(target) > 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || save.isPending) return;
    save.mutate(
      {
        body: {
          title: title.trim(),
          period: "month",
          period_start: plan.month,
          progress_mode: counted ? "target" : "tasks",
          target_value: counted ? Number(target) : null,
          unit: counted ? unit.trim() || null : null,
          from_today: true,
        },
      },
      {
        onSuccess: () => {
          setTitle("");
          setTarget("");
          setUnit("");
          setCounted(false);
          toast("Goal added. Now open a week to plan it.");
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  return (
    <form onSubmit={submit} className="mt-4 max-w-[640px]">
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{label}</span>
          <input id="add-month-goal" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={label} maxLength={300} />
        </label>
        <button type="submit" className="btn btn-primary shrink-0" disabled={!ready || save.isPending}>
          Add
        </button>
      </div>
      {counted && (
        <div className="rise mt-2 grid grid-cols-2 gap-2">
          <label>
            <span className="mb-1 block text-[13px] text-ink-2">How many in the month?</span>
            <input className="field" type="number" inputMode="decimal" min="0.01" step="any" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="60" />
          </label>
          <label>
            <span className="mb-1 block text-[13px] text-ink-2">Of what?</span>
            <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="problems, h, ₹" maxLength={30} />
          </label>
        </div>
      )}
      <button type="button" onClick={() => setCounted(!counted)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-primary hover:text-primary-hover">
        <Hash size={15} aria-hidden />
        {counted ? "No number needed" : "Count it with a number"}
      </button>
    </form>
  );
}

function CarryOver({ plan, goals }: { plan: MonthPlan; goals: Goal[] }) {
  const carry = useCarryGoals();
  if (!goals.some((g) => g.status === "active" && g.progress.percent < 100)) return null;
  const next = monthName(addMonths(plan.month, 1));
  return (
    <button
      type="button"
      className="btn btn-ghost mt-3"
      disabled={carry.isPending}
      onClick={() =>
        carry.mutate(plan.month, {
          onSuccess: (made) => toast(made.length ? `Carried ${made.length} ${made.length === 1 ? "goal" : "goals"} to ${next}` : `Already in ${next}`),
          onError: (error) => toast(error.message, "error"),
        })
      }
    >
      <CornerDownRight size={16} aria-hidden />
      Carry unfinished goals to {next}
    </button>
  );
}
