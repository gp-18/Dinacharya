"use client";

import { ArrowDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";

import { BlockDialog } from "@/components/today/block-dialog";
import { Timeline } from "@/components/today/timeline";
import { SlotFields, useSlot } from "@/components/todos/slot-fields";
import { TodosCard } from "@/components/todos/todos-card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { CalendarItem } from "@/lib/api";
import { useCalendar, useMoveItem } from "@/lib/api/calendar";
import { useEvents } from "@/lib/api/events";
import { useCreateTodo, useTodos } from "@/lib/api/todos";
import { byDate, type CalendarView as View, days, type ItemKind, KINDS, monthGrid, step, viewRange } from "@/lib/calendar";
import { formatDay, formatLongDay, formatMonth, formatRange, type IsoDate } from "@/lib/format";
import { useQueryParams } from "@/lib/use-query-params";
import { useToday } from "@/lib/use-today";

import { CalendarGrid } from "./calendar-grid";
import { EventDialog } from "./event-dialog";
import { GoalsPanel } from "./side-panel";

const VIEWS: View[] = ["month", "week", "day"];
const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;
/** Kinds with a filter chip even when the range has none (the rest appear when present). */
const ALWAYS: ItemKind[] = ["goal", "todo", "block", "trip"];

export function CalendarView() {
  const [params, navigate] = useQueryParams();
  const today = useToday();
  const view = (VIEWS as string[]).includes(params.get("view") ?? "") ? (params.get("view") as View) : "month";
  const dateParam = params.get("date");
  const anchor = dateParam && DATE_PARAM.test(dateParam) ? dateParam : today;
  const range = anchor ? viewRange(view, anchor) : null;
  const { data: items, isError } = useCalendar(range?.start ?? null, range?.end ?? null);
  const move = useMoveItem(range?.start ?? "", range?.end ?? "");
  const [hidden, setHidden] = useState<Set<ItemKind>>(new Set());
  const [creating, setCreating] = useState<IsoDate | null>(null);
  const [blockOn, setBlockOn] = useState<IsoDate | null>(null);
  const [eventOn, setEventOn] = useState<IsoDate | null>(null);
  // Event chips link here with ?event=<id>; the dialog edits that event.
  const eventId = params.get("event");
  const { data: events } = useEvents(eventId !== null);
  const openEvent = eventId ? events?.find((e) => e.id === eventId) : undefined;

  const all = items ?? [];
  const kinds = [...new Set<ItemKind>([...ALWAYS, ...all.map((i) => i.kind)])].sort(
    (a, b) => Object.keys(KINDS).indexOf(a) - Object.keys(KINDS).indexOf(b),
  );
  const visible = all.filter((i) => !hidden.has(i.kind));
  const grouped = byDate(visible);

  const title = !anchor
    ? ""
    : view === "month"
      ? formatMonth(anchor)
      : view === "week"
        ? formatRange(range!.start, range!.end)
        : formatLongDay(anchor);

  const onMove = (item: CalendarItem, date: IsoDate) =>
    move.mutate(
      { item, date },
      {
        onSuccess: () => toast(`Moved to ${formatDay(date)}`),
        onError: (error) => toast(error.message, "error"),
      },
    );

  // A day opens as "Your day"; Back returns to the month or week.
  const pickDay = (date: IsoDate) => navigate({ view: "day", date }, true);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="heading min-w-0 text-4xl leading-tight md:text-[44px]">{title || "Calendar"}</h1>
          <NavButton label={`Previous ${view}`} onClick={() => anchor && navigate({ date: step(view, anchor, -1) })}>
            <ChevronLeft size={18} aria-hidden />
          </NavButton>
          <NavButton label={`Next ${view}`} onClick={() => anchor && navigate({ date: step(view, anchor, 1) })}>
            <ChevronRight size={18} aria-hidden />
          </NavButton>
          {dateParam && (
            <button type="button" className="min-h-11 rounded-full px-3 text-[13px] font-medium text-primary" onClick={() => navigate({ date: null })}>
              Today
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-surface-2 p-1" role="group" aria-label="View">
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => navigate({ view: v === "month" ? null : v })}
                className={`min-h-11 rounded-full px-3.5 text-[13px] font-medium capitalize md:min-h-9 ${
                  view === v ? "bg-segment text-ink shadow-card" : "text-ink-2 hover:text-ink"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-primary" disabled={!anchor} onClick={() => setCreating(view === "day" ? anchor : today)}>
            <Plus size={18} aria-hidden />
            New
          </button>
        </div>
      </header>

      {view !== "day" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
            <span className="mr-1 text-[12.5px] text-ink-2">Show:</span>
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={!hidden.has(kind)}
                onClick={() =>
                  setHidden((set) => {
                    const next = new Set(set);
                    if (next.has(kind)) next.delete(kind);
                    else next.add(kind);
                    return next;
                  })
                }
                className={`chip min-h-8 ${hidden.has(kind) ? "bg-surface-2 text-muted line-through" : KINDS[kind].chip}`}
              >
                {KINDS[kind].label}
              </button>
            ))}
          </div>
          <p className="hidden text-[12.5px] text-muted md:block">Drag a task, block or one-off event to another day</p>
        </div>
      )}

      {isError && <p className="card text-sm text-danger">Couldn’t load the calendar. Try reloading.</p>}

      <div className={`grid items-start gap-[18px] ${view === "day" ? "lg:grid-cols-[minmax(0,1fr)_380px]" : "lg:grid-cols-[minmax(0,1fr)_300px]"}`}>
        <div className="flex min-w-0 flex-col gap-[18px]">
          {!anchor || !today ? (
            <div className="card h-[520px] animate-pulse" aria-hidden />
          ) : view === "day" ? (
            <>
              <NoTimeYet date={anchor} />
              <Timeline
                date={anchor}
                actions={
                  <>
                    {anchor >= today && (
                      <button type="button" className="btn btn-ghost" onClick={() => setCreating(anchor)}>
                        <Plus size={16} aria-hidden />
                        Add to-do
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost" onClick={() => setEventOn(anchor)}>
                      <Plus size={16} aria-hidden />
                      Add event
                    </button>
                  </>
                }
              />
            </>
          ) : (
            <CalendarGrid
              days={view === "month" ? monthGrid(anchor) : days(range!.start, 7)}
              items={grouped}
              today={today}
              month={view === "month" ? anchor : undefined}
              layout={view}
              onMove={onMove}
              onPickDay={pickDay}
            />
          )}
        </div>
        {view === "day" ? <TodosCard date={anchor ?? undefined} /> : today && <GoalsPanel today={today} />}
      </div>

      <NewItemDialog
        date={creating}
        onClose={() => setCreating(null)}
        onBlock={(date) => {
          setCreating(null);
          setBlockOn(date);
        }}
        onEvent={(date) => {
          setCreating(null);
          setEventOn(date);
        }}
      />
      <EventDialog
        editing={eventOn ? { event: null, date: eventOn } : openEvent ? { event: openEvent, date: openEvent.start_date } : null}
        onClose={() => (eventOn ? setEventOn(null) : navigate({ event: null }))}
      />
      {blockOn && <BlockDialog editing={{ block: null }} date={blockOn} onClose={() => setBlockOn(null)} />}
    </>
  );
}

/** Phone: the to-dos sit under a tall timeline, so the ones not on it are named above it. */
function NoTimeYet({ date }: { date: IsoDate }) {
  const { data } = useTodos(date);
  const titles = data ? [...data.items.filter((t) => !t.time && !t.done), ...data.planned].map((t) => t.title) : [];
  if (!titles.length) return null;
  return (
    <a href="#todos-heading" className="flex min-h-11 items-center gap-2 rounded-2xl bg-tint-lavender px-4 py-2.5 text-[13px] text-violet-ink lg:hidden">
      <span className="min-w-0 flex-1">
        <span className="font-semibold">No time yet:</span> {titles.join(", ")}
      </span>
      <ArrowDown size={16} aria-hidden className="shrink-0" />
    </a>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink">
      {children}
    </button>
  );
}

type NewProps = { date: IsoDate | null; onClose: () => void; onBlock: (date: IsoDate) => void; onEvent: (date: IsoDate) => void };

function NewItemDialog({ date, onClose, onBlock, onEvent }: NewProps) {
  return (
    <Dialog open={date !== null} onClose={onClose} title={date ? `New on ${formatDay(date)}` : "New"}>
      {date && <NewTodoForm key={date} date={date} onDone={onClose} onBlock={() => onBlock(date)} onEvent={() => onEvent(date)} />}
    </Dialog>
  );
}

function NewTodoForm({ date, onDone, onBlock, onEvent }: { date: IsoDate; onDone: () => void; onBlock: () => void; onEvent: () => void }) {
  const [title, setTitle] = useState("");
  const slot = useSlot(date);
  const create = useCreateTodo();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({ title: title.trim(), date, ...slot.body }, { onSuccess: () => (toast(`Added to ${formatDay(date)}`), onDone()) });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="To-do">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call Rahul" maxLength={300} required autoFocus data-autofocus />
      </Field>
      <SlotFields slot={slot} />
      {create.error && (
        <p role="alert" className="text-sm text-danger">
          {create.error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost" onClick={onEvent}>
          Event or birthday
        </button>
        <button type="button" className="btn btn-ghost" onClick={onBlock}>
          Time block
        </button>
        <button type="submit" className="btn btn-primary ml-auto" disabled={create.isPending || !title.trim()}>
          Add to-do
        </button>
      </div>
    </form>
  );
}

