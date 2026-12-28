"use client";

import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Habit, Routine } from "@/lib/api";
import { useDeleteRoutine, useRoutines, useSaveRoutine } from "@/lib/api/routines";
import { formatTime, type IsoDate } from "@/lib/format";
import { reorder, stepsToday } from "@/lib/routines";

const onError = (error: Error) => toast(error.message, "error");

/** Morning, evening…: habits done together, ticked on one screen, with one reminder (SPEC 3.8). */
export function RoutinesCard({ habits, today }: { habits: Habit[]; today: IsoDate }) {
  const { data: routines } = useRoutines();
  const [editing, setEditing] = useState<{ routine: Routine | null } | null>(null);
  if (!routines) return null;
  return (
    <section className="card" aria-labelledby="routines-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="routines-h" className="heading text-[25px]">
          Routines
        </h2>
        <button type="button" className="btn btn-ghost" onClick={() => setEditing({ routine: null })}>
          <Plus size={16} aria-hidden /> New routine
        </button>
      </div>
      {routines.length === 0 ? (
        <p className="mt-1 text-sm text-ink-2">
          Group habits you do together, like water, shloka and a walk each morning. Tick them on one screen, with one reminder instead of one each.
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {routines.map((r) => (
            <li key={r.id} className="flex items-center gap-1 rounded-[16px] bg-surface-2 pr-2">
              <RoutineLink routine={r} habits={habits} today={today} />
              <button
                type="button"
                aria-label={`Edit ${r.name}`}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink"
                onClick={() => setEditing({ routine: r })}
              >
                <Pencil size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.routine ? "Edit routine" : "New routine"}>
        <RoutineForm key={editing?.routine?.id ?? "new"} routine={editing?.routine ?? null} habits={habits} onClose={() => setEditing(null)} />
      </Dialog>
    </section>
  );
}

/** A routine's name, how much of it is done today, and the way in. */
export function RoutineLink({ routine, habits, today }: { routine: Routine; habits: Habit[]; today: IsoDate }) {
  const steps = stepsToday(routine, habits, today);
  const done = steps.filter((h) => h.done_today).length;
  return (
    <Link href={`/routine?id=${routine.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-[16px] px-4 py-2">
      <ListChecks size={18} aria-hidden className="shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium text-ink">{routine.name}</span>
        <span className="block text-[12px] text-muted">
          {steps.length === 0 ? "Nothing today" : done === steps.length ? "All done today" : `${done} of ${steps.length} done`}
          {routine.remind_at && ` · ${formatTime(routine.remind_at)}`}
        </span>
      </span>
    </Link>
  );
}

function RoutineForm({ routine, habits, onClose }: { routine: Routine | null; habits: Habit[]; onClose: () => void }) {
  const save = useSaveRoutine();
  const remove = useDeleteRoutine();
  const [name, setName] = useState(routine?.name ?? "");
  const [remind, setRemind] = useState(routine?.remind_at?.slice(0, 5) ?? "");
  const [picked, setPicked] = useState<string[]>(routine?.habit_ids ?? []);
  const chosen = picked.flatMap((id) => habits.find((h) => h.id === id) ?? []);
  const rest = habits.filter((h) => !picked.includes(h.id));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: routine?.id ?? null, body: { name: name.trim(), remind_at: remind || null, habit_ids: picked } },
      {
        onSuccess: () => {
          toast(routine ? "Routine saved" : "Routine added");
          onClose();
        },
        onError,
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus data-autofocus placeholder="Morning" />
      </Field>
      <Field label="Remind me at (optional)">
        <input type="time" className="field w-40" value={remind} onChange={(e) => setRemind(e.target.value)} />
        <span className="text-[12.5px] text-muted">One reminder listing what’s left. It replaces the reminders of the habits inside.</span>
      </Field>
      {chosen.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-ink-2">In this order</h3>
          <ol className="mt-1 flex flex-col">
            {chosen.map((h, i) => (
              <li key={h.id} className="flex items-center gap-1">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-[14px] text-ink">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked onChange={() => setPicked(picked.filter((id) => id !== h.id))} />
                  <span className="truncate">{h.name}</span>
                </label>
                <MoveButton label={`Move ${h.name} up`} disabled={i === 0} onClick={() => setPicked(reorder(chosen.map((c) => c.id), i, -1))}>
                  <ArrowUp size={15} aria-hidden />
                </MoveButton>
                <MoveButton label={`Move ${h.name} down`} disabled={i === chosen.length - 1} onClick={() => setPicked(reorder(chosen.map((c) => c.id), i, 1))}>
                  <ArrowDown size={15} aria-hidden />
                </MoveButton>
              </li>
            ))}
          </ol>
        </div>
      )}
      {rest.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-ink-2">{chosen.length ? "Add more" : "Which habits?"}</h3>
          <ul className="mt-1 flex flex-col">
            {rest.map((h) => (
              <li key={h.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] text-ink">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={false} onChange={() => setPicked([...picked, h.id])} />
                  <span className="min-w-0 flex-1 truncate">{h.name}</span>
                  {h.routine_id && h.routine_id !== routine?.id && <span className="text-xs text-muted">in another routine</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {routine ? (
          <button
            type="button"
            className="btn btn-ghost text-danger"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(routine.id, {
                onSuccess: () => {
                  toast("Routine removed; its habits stay");
                  onClose();
                },
                onError,
              })
            }
          >
            Remove routine
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || !chosen.length || save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

function MoveButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}
