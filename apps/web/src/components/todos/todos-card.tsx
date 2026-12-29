"use client";

import { Clock3, Pin } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { SwipeRow } from "@/components/ui/swipe-row";
import { toast } from "@/components/ui/toast";
import type { PlannedTodo, Todo } from "@/lib/api";
import { useNextFree } from "@/lib/api/day";
import { useTimeBlocks } from "@/lib/api/today";
import { useCreateTodo, useDeleteTodo, useMakePlanned, useTodos, useUpdateTodo } from "@/lib/api/todos";
import { todoLength } from "@/lib/day";
import { addDays, formatAmount, formatDay, formatMinutes, formatTime, type IsoDate } from "@/lib/format";
import { chainLabel } from "@/lib/goals";
import { firstStepNote, isPutOff } from "@/lib/put-off";
import { toTime } from "@/lib/timeline";
import { useToday } from "@/lib/use-today";

import { addedAt, SlotFields, useSlot } from "./slot-fields";
import { TodoDialog } from "./todo-dialog";

/** A day's to-dos (SPEC 3.1), today's by default: from your goals, then your own, with an add input. */
export function TodosCard({ date }: { date?: IsoDate }) {
  const today = useToday();
  const day = date ?? today;
  const { data, isPending, isError } = useTodos(day);
  const [editing, setEditing] = useState<Todo | null>(null);
  const items = data?.items ?? [];
  const fromGoals = items.filter((t) => t.source === "goal");
  const own = items.filter((t) => t.source === "own");
  const planned = data?.planned ?? [];
  const done = items.filter((t) => t.done).length;
  const when = !today || !day || day === today ? "today" : day < today ? "past" : "ahead";
  // Plan my day puts to-dos on the timeline as blocks; the list shows the same time.
  const { data: blocks } = useTimeBlocks(day);
  const slots: Slots = new Map((blocks ?? []).flatMap((b) => (b.todo_id ? [[b.todo_id, b.start_time.slice(0, 5)]] : [])));

  return (
    <section className="card card-lift" aria-labelledby="todos-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="todos-heading" className="heading text-[25px]">
          {when === "today" ? "Today’s to-dos" : "To-dos"}
        </h2>
        {data && items.length + planned.length > 0 && (
          <span className="text-[12.5px] text-muted">
            {when === "ahead" ? `${items.length + planned.length} planned` : `${done} of ${items.length} done`}
          </span>
        )}
      </div>

      {isError ? (
        <p className="mt-3 text-sm text-danger">Couldn’t load the to-dos. Try reloading.</p>
      ) : isPending || !today || !day ? (
        <div className="mt-4 flex flex-col gap-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded-[12px] bg-surface-2" />
          ))}
        </div>
      ) : (
        <>
          <GroupHeading tone="text-violet-ink" title="From your goals" note={when === "today" ? "Made each morning from today’s share of your goals" : "The day’s share of your goals"} />
          {fromGoals.length > 0 && <TodoList todos={fromGoals} day={day} today={today} slots={slots} onEdit={setEditing} />}
          {planned.length > 0 && <PlannedList planned={planned} day={day} today={today} onEdit={setEditing} />}
          {fromGoals.length + planned.length === 0 && (
            <p className="border-t border-border py-3 text-sm text-ink-2">
              Nothing from your goals {when === "today" ? "today" : "that day"}.{" "}
              {when !== "past" && (
                <Link href="/plans" className="font-medium text-primary hover:text-primary-hover">
                  Add a target or a step
                </Link>
              )}
            </p>
          )}

          <GroupHeading tone="text-blue-ink" title="Your own" note={when === "today" ? "Anything else for today" : "Anything else for the day"} />
          {when === "past" && own.length === 0 && <p className="border-t border-border py-3 text-sm text-ink-2">Nothing of your own that day.</p>}
          <TodoList todos={own} day={day} today={today} slots={slots} onEdit={setEditing} />
          {when !== "past" && <AddTodo date={day} today={today} />}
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

/** Goal work on a later day. It becomes a to-do that morning, or as soon as it gets a time or is opened. */
function PlannedList({ planned, day, today, onEdit }: { planned: PlannedTodo[]; day: IsoDate; today: IsoDate; onEdit: (todo: Todo) => void }) {
  const make = useMakePlanned();
  const nextFree = useNextFree(day);
  const onError = (error: Error) => toast(error.message, "error");
  const open = (work: PlannedTodo) => make.mutate({ work }, { onSuccess: onEdit, onError });
  const giveTime = (work: PlannedTodo) => {
    const start = nextFree(todoLength({ est_minutes: null, share: work.share }));
    if (start === null) return open(work);
    make.mutate({ work, time: toTime(start) }, { onSuccess: () => toast(addedAt(toTime(start))), onError });
  };
  return (
    <ul>
      {planned.map((work) => (
        <li key={`${work.kind}:${work.id}`} className="flex items-center gap-x-2 border-t border-border py-0.5">
          <span className="grid size-11 shrink-0 place-items-center" aria-hidden>
            <span className="size-[22px] rounded-[7px] border border-dashed border-border-strong" />
          </span>
          <button type="button" onClick={() => open(work)} disabled={make.isPending} className="min-h-11 min-w-0 flex-1 py-1 text-left">
            <span className="block text-[14.5px] font-medium">{work.title}</span>
            <TodoMeta todo={work} day={day} today={today} />
          </button>
          <SetTime title={work.title} onClick={() => giveTime(work)} disabled={make.isPending} />
        </li>
      ))}
    </ul>
  );
}

function SetTime({ title, onClick, disabled }: { title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`Set time: put ${title} in the next free time`}
      className="flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap text-primary hover:text-primary-hover"
    >
      <Clock3 size={13} aria-hidden />
      Set time
    </button>
  );
}

type ListProps = { todos: Todo[]; day: IsoDate; today: IsoDate; slots: Slots; onEdit: (todo: Todo) => void };

function TodoList({ todos, day, today, slots, onEdit }: ListProps) {
  const update = useUpdateTodo();
  const nextFree = useNextFree(day);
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
      { onSuccess: () => toast(addedAt(toTime(start))), onError: (error) => toast(error.message, "error") },
    );
  };

  return (
    <ul>
      {todos.map((todo, i) => (
        <SwipeRow
          key={todo.id}
          className="flex flex-wrap items-center gap-x-2 border-t border-border py-0.5"
          right={todo.done ? undefined : { label: "✓ Done", tone: "bg-tint-sage text-green-ink", run: () => toggle(todo) }}
          left={todo.source === "own" && !todo.done && day === today ? { label: "Tomorrow →", tone: "bg-tint-sky text-blue-ink", run: () => tomorrow(todo) } : undefined}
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
            <TodoMeta todo={todo} day={day} today={today} />
          </button>
          {timeOf(todo) ? (
            <span className="text-xs whitespace-nowrap text-muted">{formatTime(timeOf(todo)!)}</span>
          ) : (
            !todo.done && day >= today && <SetTime title={todo.title} onClick={() => giveTime(todo)} />
          )}
          {isPutOff(todo) && <PutOff todo={todo} today={today} onSchedule={() => onEdit(todo)} />}
        </SwipeRow>
      ))}
    </ul>
  );
}

type MetaOf = Pick<Todo, "chain" | "share"> & Partial<Pick<Todo, "est_minutes" | "moved_from_date" | "dont_miss_twice" | "done">>;

function TodoMeta({ todo, day, today }: { todo: MetaOf; day: IsoDate; today: IsoDate }) {
  const chain = chainLabel(todo.chain, today);
  const parts = [
    todo.share && `${day === today ? "today’s" : "the day’s"} share: ${formatAmount(todo.share.value, todo.share.unit)}`,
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

/** A new to-do goes into the next free time unless another time, or none, is picked. */
function AddTodo({ date, today }: { date: IsoDate; today: IsoDate }) {
  const [title, setTitle] = useState("");
  const slot = useSlot(date);
  const create = useCreateTodo();
  const label = `Add a to-do for ${date === today ? "today" : formatDay(date)}`;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      { title: title.trim(), date, ...slot.body },
      {
        onSuccess: () => {
          setTitle("");
          slot.setPicked(null);
          if (slot.time) toast(addedAt(slot.time));
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };
  return (
    <form onSubmit={submit} className="mt-2.5 flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{label}</span>
          <input className="field rounded-full px-4" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={label} maxLength={300} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!title.trim() || create.isPending}>
          Add
        </button>
      </div>
      <SlotFields slot={slot} />
    </form>
  );
}
