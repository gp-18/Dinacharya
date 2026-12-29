"use client";

import { CalendarArrowUp, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { TimeField } from "@/components/ui/time-field";
import { toast } from "@/components/ui/toast";
import type { Todo } from "@/lib/api";
import { useDeleteTodo, useUpdateTodo } from "@/lib/api/todos";
import { addDays, formatDay, formatTime, type IsoDate, minutesBefore } from "@/lib/format";
import { chainLabel } from "@/lib/goals";

type Props = {
  todo: Todo | null;
  today: IsoDate;
  /** When its block on the timeline starts ("HH:MM"), if Plan my day gave it one. */
  slot?: string;
  onClose: () => void;
};

/** Edit a to-do: title, time, estimate, notes, pin; move it to tomorrow or remove it. */
export function TodoDialog({ todo, today, slot, onClose }: Props) {
  const chain = todo && chainLabel(todo.chain, today);
  return (
    <Dialog
      open={todo !== null}
      onClose={onClose}
      title="Edit to-do"
      aside={
        chain && (
          <span className="chip max-w-full bg-tint-lavender text-violet-ink" title={chain}>
            <span className="truncate">{chain}</span>
          </span>
        )
      }
    >
      {todo && <TodoForm key={todo.id} todo={todo} today={today} slot={slot} onDone={onClose} />}
    </Dialog>
  );
}

function TodoForm({ todo, today, slot, onDone }: { todo: Todo; today: IsoDate; slot?: string; onDone: () => void }) {
  const startsAt = todo.time?.slice(0, 5) ?? slot ?? "";
  const [title, setTitle] = useState(todo.title);
  const [time, setTime] = useState(startsAt);
  const [est, setEst] = useState(todo.est_minutes?.toString() ?? "");
  const [notes, setNotes] = useState(todo.notes);
  const [pinned, setPinned] = useState(todo.pinned);
  const update = useUpdateTodo();
  const remove = useDeleteTodo();
  const onError = (error: Error) => toast(error.message, "error");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      {
        todo,
        // An untouched time isn't sent: the block it may come from stays as it is.
        body: { title: title.trim(), ...(time !== startsAt && { time: time || null }), est_minutes: est ? Number(est) : null, notes, pinned },
      },
      { onSuccess: onDone, onError },
    );
  };

  // From a day gone by it comes back to today; otherwise it goes one day on.
  const target = todo.date < today ? today : addDays(todo.date, 1);
  const targetName = target === today ? "today" : target === addDays(today, 1) ? "tomorrow" : formatDay(target);
  const move = () =>
    update.mutate(
      { todo, body: { date: target } },
      {
        onSuccess: () => {
          toast(`Moved to ${targetName}`);
          onDone();
        },
        onError,
      },
    );

  const removeTodo = () =>
    remove.mutate(todo, {
      onSuccess: () => {
        toast(todo.source === "goal" ? "Removed from the day" : "To-do deleted");
        onDone();
      },
      onError,
    });

  const busy = update.isPending || remove.isPending;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="To-do">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Time (optional)">
          <TimeField value={time} onChange={setTime} placeholder="Any time" />
        </Field>
        <Field label="Estimate (minutes)">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            className="field"
            value={est}
            onChange={(e) => setEst(e.target.value)}
            placeholder="25"
          />
        </Field>
      </div>
      {time && (
        <p className="-mt-2 text-[12px] text-muted">
          It shows in Your day{(todo.time || time !== startsAt) && `, and you’ll get a reminder at ${formatTime(minutesBefore(time))}`}.
        </p>
      )}
      <Field label="Notes">
        <textarea
          className="field min-h-20 py-2.5"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
        />
      </Field>
      <label className="flex min-h-11 items-center gap-2.5 text-sm">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="size-4" />
        Pin to the top
      </label>

      <div className="flex flex-wrap items-center gap-2">
        {!todo.done && (
          <button type="button" className="btn btn-ghost px-3" onClick={move} disabled={busy}>
            <CalendarArrowUp size={16} aria-hidden />
            Move to {targetName}
          </button>
        )}
        <button type="button" className="btn px-3 text-danger hover:bg-tint-peach" onClick={removeTodo} disabled={busy}>
          <Trash2 size={16} aria-hidden />
          {todo.source === "goal" ? (todo.date === today ? "Remove from today" : "Remove from this day") : "Delete"}
        </button>
        <button type="submit" className="btn btn-primary ml-auto" disabled={busy || !title.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}
