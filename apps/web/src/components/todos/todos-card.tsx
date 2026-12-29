"use client";

import { Clock3, Pin } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { Select } from "@/components/ui/select";
import { SwipeRow } from "@/components/ui/swipe-row";
import { TimeField } from "@/components/ui/time-field";
import { toast } from "@/components/ui/toast";
import type { Todo } from "@/lib/api";
import { useNextFree } from "@/lib/api/day";
import { useTimeBlocks } from "@/lib/api/today";
import { useCreateTodo, useDeleteTodo, useTodos, useUpdateTodo } from "@/lib/api/todos";
import { DEFAULT_LENGTH, todoLength } from "@/lib/day";
import { addDays, formatAmount, formatDay, formatMinutes, formatTime, type IsoDate, minutesBefore } from "@/lib/format";
import { chainLabel } from "@/lib/goals";
import { firstStepNote, isPutOff } from "@/lib/put-off";
import { toTime } from "@/lib/timeline";
import { useToday } from "@/lib/use-today";

import { TodoDialog } from "./todo-dialog";

/** Today's to-dos (SPEC 3.1): from your goals, then your own, with an add input. */
export function TodosCard() {
  const today = useToday();
  const { data, isPending, isError } = useTodos(today);
  const [editing, setEditing] = useState<Todo | null>(null);
  const items = data?.items ?? [];
  const fromGoals = items.filter((t) => t.source === "goal");
  const own = items.filter((t) => t.source === "own");
  const done = items.filter((t) => t.done).length;
  // Plan my day puts to-dos on the timeline as blocks; the list shows the same time.
  const { data: blocks } = useTimeBlocks(today);
  const slots: Slots = new Map((blocks ?? []).flatMap((b) => (b.todo_id ? [[b.todo_id, b.start_time.slice(0, 5)]] : [])));

  return (
    <section className="card card-lift" aria-labelledby="todos-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="todos-heading" className="heading text-[25px]">
          Today’s to-dos
        </h2>
        {data && (
          <span className="text-[12.5px] text-muted">
            {done} of {items.length} done
          </span>
        )}
      </div>

      {isError ? (
        <p className="mt-3 text-sm text-danger">Couldn’t load today’s to-dos. Try reloading.</p>
      ) : isPending || !today ? (
        <div className="mt-4 flex flex-col gap-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded-[12px] bg-surface-2" />
          ))}
        </div>
      ) : (
        <>
          <GroupHeading tone="text-violet-ink" title="From your goals" note="Made each morning from today’s share of your goals" />
          {fromGoals.length ? (
            <TodoList todos={fromGoals} today={today} slots={slots} onEdit={setEditing} />
          ) : (
            <p className="border-t border-border py-3 text-sm text-ink-2">
              Nothing from your goals today.{" "}
              <Link href="/plans" className="font-medium text-primary hover:text-primary-hover">
                Add a target or a step
              </Link>
            </p>
          )}

          <GroupHeading tone="text-blue-ink" title="Your own" note="Anything else for today" />
          <TodoList todos={own} today={today} slots={slots} onEdit={setEditing} />
          <AddTodo today={today} />
        </>
      )}
      {today && <TodoDialog todo={editing} today={today} slot={editing ? slots.get(editing.id) : undefined} onClose={() => setEditing(null)} />}
    </section>
  );
}

function GroupHeading({ tone, title, note }: { tone: string; title: string; note: string }) {
  return (
    <div className="mt-3.5 mb-0.5 flex flex-wrap items-center justify-between gap-x-3">
      <h3 className={`eyebrow ${tone}`}>{title}</h3>
      <span className="text-[11.5px] text-muted">{note}</span>
    </div>
  );
}

/** When each to-do's block starts, by to-do id. */
type Slots = Map<string, string>;

const CHEERS = ["Nice!", "Done!"];

function TodoList({ todos, today, slots, onEdit }: { todos: Todo[]; today: IsoDate; slots: Slots; onEdit: (todo: Todo) => void }) {
  const update = useUpdateTodo();
  const nextFree = useNextFree(today);
  const timeOf = (todo: Todo) => todo.time ?? slots.get(todo.id);
  const toggle = (todo: Todo) =>
    update.mutate({ todo, body: { done: !todo.done } }, { onError: (error) => toast(error.message, "error") });
  const tomorrow = (todo: Todo) =>
    update.mutate(
      { todo, body: { date: addDays(today, 1) } },
      { onSuccess: () => toast(`Moved “${todo.title}” to tomorrow`), onError: (error) => toast(error.message, "error") },
    );

  /** One tap: into the next free time, to be dragged elsewhere if that doesn't suit. A full day opens the editor. */
  const giveTime = (todo: Todo) => {
    const start = nextFree(todoLength(todo));
    if (start === null) return onEdit(todo);
    update.mutate(
      { todo, body: { time: toTime(start) } },
      { onSuccess: () => toast(added(toTime(start))), onError: (error) => toast(error.message, "error") },
    );
  };

  return (
    <ul>
      {todos.map((todo, i) => (
        <SwipeRow
          key={todo.id}
          className="flex flex-wrap items-center gap-x-2 border-t border-border py-0.5"
          right={todo.done ? undefined : { label: "✓ Done", tone: "bg-tint-sage text-green-ink", run: () => toggle(todo) }}
          left={todo.source === "own" && !todo.done ? { label: "Tomorrow →", tone: "bg-tint-sky text-blue-ink", run: () => tomorrow(todo) } : undefined}
        >
          <CheckButton
            checked={todo.done}
            label={`${todo.done ? "Untick" : "Tick"} ${todo.title}`}
            onToggle={() => toggle(todo)}
            cheer={todo.dont_miss_twice ? "Streak saved" : CHEERS[i % CHEERS.length]}
          />
          <button type="button" onClick={() => onEdit(todo)} className="min-h-11 min-w-0 flex-1 py-1 text-left">
            <span className={`block text-[14.5px] font-medium ${todo.done ? "text-muted line-through" : ""}`}>
              {todo.pinned && <Pin size={13} className="mr-1 inline -translate-y-px text-amber" aria-label="Pinned" />}
              {todo.title}
            </span>
            <TodoMeta todo={todo} today={today} />
          </button>
          {timeOf(todo) ? (
            <span className="text-xs whitespace-nowrap text-muted">{formatTime(timeOf(todo)!)}</span>
          ) : (
            !todo.done && (
              <button
                type="button"
                onClick={() => giveTime(todo)}
                aria-label={`Set time: put ${todo.title} in your next free time`}
                className="flex min-h-11 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap text-primary hover:text-primary-hover"
              >
                <Clock3 size={13} aria-hidden />
                Set time
              </button>
            )
          )}
          {isPutOff(todo) && <PutOff todo={todo} today={today} onSchedule={() => onEdit(todo)} />}
        </SwipeRow>
      ))}
    </ul>
  );
}

function TodoMeta({ todo, today }: { todo: Todo; today: IsoDate }) {
  const chain = chainLabel(todo.chain, today);
  const parts = [
    todo.share && `today’s share: ${formatAmount(todo.share.value, todo.share.unit)}`,
    todo.est_minutes && `est ${formatMinutes(todo.est_minutes)}`,
    todo.moved_from_date && `moved from ${formatDay(todo.moved_from_date)}`,
  ].filter(Boolean);
  if (!chain && !parts.length && !todo.dont_miss_twice) return null;
  return (
    <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted">
      {todo.dont_miss_twice && !todo.done && <span className="chip bg-tint-peach font-semibold text-danger">Don’t miss twice</span>}
      {chain && (
        <span className="chip max-w-full bg-tint-lavender text-violet-ink" title={chain}>
          <span className="truncate">{chain}</span>
        </span>
      )}
      {parts.length > 0 && <span>{parts.join(" · ")}</span>}
    </span>
  );
}

/** Gentle rescheduling (SPEC 3.14): after three moves, ask what to do with it instead of a fourth. */
function PutOff({ todo, today, onSchedule }: { todo: Todo; today: IsoDate; onSchedule: () => void }) {
  const [breaking, setBreaking] = useState(false);
  const [step, setStep] = useState("");
  const create = useCreateTodo();
  const drop = useDeleteTodo();
  const busy = create.isPending || drop.isPending;

  const dropIt = () =>
    drop.mutate(todo, { onSuccess: () => toast("Dropped. One less thing."), onError: (e) => toast(e.message, "error") });

  const saveStep = (e: FormEvent) => {
    e.preventDefault();
    const title = step.trim();
    if (!title || busy) return;
    create.mutate(
      { title, date: today, est_minutes: 15, notes: firstStepNote(todo.title), goal_id: todo.goal_id ?? null },
      {
        onSuccess: () => drop.mutate(todo, { onSuccess: () => toast("Swapped for its first small step") }),
        onError: (err) => toast(err.message, "error"),
      },
    );
  };

  return (
    <div className="mb-2 ml-12 basis-full rounded-[12px] bg-tint-peach px-3 py-2 text-[13px] text-ink">
      <p className="font-medium">
        Moved {todo.times_moved} times: break it down, schedule it, or drop it?
      </p>
      {breaking ? (
        <form onSubmit={saveStep} className="mt-2 flex flex-wrap gap-2">
          <label className="min-w-0 flex-1 basis-48">
            <span className="sr-only">First small step for {todo.title}</span>
            <input
              className="field min-h-11 rounded-full px-4"
              value={step}
              onChange={(e) => setStep(e.target.value)}
              placeholder="A first step that takes 15 minutes"
              maxLength={300}
              autoFocus
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!step.trim() || busy}>
            Swap
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setBreaking(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost min-h-11" onClick={() => setBreaking(true)}>
            Break it down
          </button>
          <button type="button" className="btn btn-ghost min-h-11" onClick={onSchedule}>
            Schedule it
          </button>
          <button type="button" className="btn btn-ghost min-h-11 text-danger" onClick={dropIt} disabled={busy}>
            Drop it
          </button>
        </div>
      )}
    </div>
  );
}

/** "In Your day at 3:30 pm · reminder at 3:20 pm" */
const added = (time: string) => `In Your day at ${formatTime(time)} · reminder at ${formatTime(minutesBefore(time))}`;

const LENGTHS = [15, 30, 45, 60, 90, 120, 180];

/** A new to-do goes into the next free time unless another time, or none, is picked. */
function AddTodo({ today }: { today: IsoDate }) {
  const [title, setTitle] = useState("");
  const [length, setLength] = useState(DEFAULT_LENGTH);
  /** The time someone picked ("" = any time); null while it follows the next free one. */
  const [picked, setPicked] = useState<string | null>(null);
  const create = useCreateTodo();
  const free = useNextFree(today)(length);
  const time = picked ?? (free === null ? "" : toTime(free));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      { title: title.trim(), date: today, time: time || null, est_minutes: time ? length : null },
      {
        onSuccess: () => {
          setTitle("");
          setPicked(null);
          if (time) toast(added(time));
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };
  return (
    <form onSubmit={submit} className="mt-2.5 flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Add a to-do for today</span>
          <input
            className="field rounded-full px-4"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a to-do for today"
            maxLength={300}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!title.trim() || create.isPending}>
          Add
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-[136px]">
          <TimeField value={time} onChange={setPicked} step={5} placeholder="Any time" aria-label="Start time" />
        </div>
        {time && (
          <div className="w-[116px]">
            <Select value={length} onChange={(v) => setLength(Number(v))} aria-label="How long">
              {LENGTHS.map((m) => (
                <option key={m} value={m}>
                  {formatMinutes(m)}
                </option>
              ))}
            </Select>
          </div>
        )}
        <p className="min-w-0 flex-1 basis-44 text-xs text-muted">
          {!time
            ? "No time: it stays in this list, with no reminder."
            : `${picked === null ? "Your next free time. " : ""}Reminder at ${formatTime(minutesBefore(time))}.`}
        </p>
      </div>
    </form>
  );
}
