"use client";

import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { SavingsChallenge } from "@/lib/api";
import { useCreateChallenge, useDeleteChallenge, useRenameChallenge } from "@/lib/api/savings";
import { formatDay, type IsoDate, weekStart } from "@/lib/format";
import { parseAmount, rupees } from "@/lib/money";
import { ladderProblem, lastWeekAmount, type Preset, PRESETS } from "@/lib/savings";

import { LadderBars } from "./ladder-bars";

type NewProps = {
  open: boolean;
  preset: Preset | null;
  today: IsoDate | null;
  onClose: () => void;
  onCreated: (id: string) => void;
};

export function NewChallengeDialog({ open, preset, today, onClose, onCreated }: NewProps) {
  return (
    <Dialog open={open} onClose={onClose} title="New savings challenge">
      {open && today && <NewForm key={preset?.title ?? "custom"} preset={preset} today={today} onClose={onClose} onCreated={onCreated} />}
    </Dialog>
  );
}

function NewForm({ preset, today, onClose, onCreated }: { preset: Preset | null; today: IsoDate; onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreateChallenge();
  const [title, setTitle] = useState(preset?.title ?? "");
  const [start, setStart] = useState(String(preset?.start ?? PRESETS[0].start));
  const [goal, setGoal] = useState(String(preset?.goal ?? PRESETS[0].goal));
  const [from, setFrom] = useState(today);

  const startAmount = parseAmount(start) ?? 0;
  const goalAmount = parseAmount(goal) ?? 0;
  const problem = ladderProblem(startAmount, goalAmount);
  const monday = weekStart(from || today);

  const choose = (p: Preset) => {
    setTitle(p.title);
    setStart(String(p.start));
    setGoal(String(p.goal));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (problem) return;
    create.mutate(
      { title: title.trim(), start_amount: startAmount, goal_amount: goalAmount, start_date: from || today },
      {
        onSuccess: (c) => {
          toast(`${c.title} started · week 1 is ${rupees(c.start_amount)}`);
          onCreated(c.id);
          onClose();
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Start from a chart">
        {PRESETS.map((p) => {
          const active = startAmount === p.start && goalAmount === p.goal;
          return (
            <button
              key={p.title}
              type="button"
              aria-pressed={active}
              onClick={() => choose(p)}
              className={`min-h-11 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                active ? "border-transparent bg-inverse text-on-inverse" : "border-border text-ink-2 hover:text-ink"
              }`}
            >
              {p.title}
            </button>
          );
        })}
      </div>

      <Field label="Name">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Bike fund" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Week 1 (₹)">
          <input className="field" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Goal after 52 weeks (₹)">
          <input className="field" inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value)} required />
        </Field>
      </div>
      <Field label="Start in the week of">
        <input className="field" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
      </Field>

      <div className="rounded-tile border border-border bg-surface-2 p-4" aria-live="polite">
        {problem ? (
          <p className="text-sm text-danger">{problem}</p>
        ) : (
          <div className="flex items-end gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink">
                {rupees(startAmount)} in week 1, rising to {rupees(lastWeekAmount(startAmount, goalAmount))} in week 52
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {rupees(goalAmount)} in all · weeks run Monday to Sunday from {formatDay(monday)}
              </p>
            </div>
            <div className="w-28 shrink-0">
              <LadderBars start={startAmount} goal={goalAmount} />
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!!problem || create.isPending}>
          {create.isPending ? "Starting…" : "Start challenge"}
        </button>
      </div>
    </form>
  );
}

export function EditChallengeDialog({ challenge, open, onClose }: { challenge: SavingsChallenge; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Edit challenge">
      {open && <EditForm challenge={challenge} onClose={onClose} />}
    </Dialog>
  );
}

function EditForm({ challenge, onClose }: { challenge: SavingsChallenge; onClose: () => void }) {
  const rename = useRenameChallenge();
  const remove = useDeleteChallenge();
  const [title, setTitle] = useState(challenge.title);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    rename.mutate(
      { id: challenge.id, title: title.trim() },
      {
        onSuccess: () => {
          toast("Challenge renamed");
          onClose();
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  const destroy = () => {
    if (!window.confirm(`Delete “${challenge.title}” and its ${challenge.weeks_saved} ticked weeks? This can't be undone.`)) return;
    remove.mutate(challenge.id, {
      onSuccess: () => {
        toast("Challenge deleted");
        onClose();
      },
      onError: (error) => toast(error.message, "error"),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required autoFocus />
      </Field>
      <p className="text-xs text-muted">
        The amounts stay as they are ({rupees(challenge.start_amount)} up to {rupees(challenge.goal_amount)}), so ticked weeks keep their meaning.
        For different numbers, start a new challenge.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn btn-ghost text-danger" onClick={destroy} disabled={remove.isPending}>
          Delete
        </button>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={rename.isPending}>
            Save
          </button>
        </div>
      </div>
    </form>
  );
}
