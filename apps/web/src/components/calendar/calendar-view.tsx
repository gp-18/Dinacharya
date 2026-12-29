"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { BlockDialog } from "@/components/today/block-dialog";
import { Timeline } from "@/components/today/timeline";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { TimeField } from "@/components/ui/time-field";
import { toast } from "@/components/ui/toast";
import type { CalendarItem } from "@/lib/api";
import { useCalendar, useMoveItem } from "@/lib/api/calendar";
import { useEvents } from "@/lib/api/events";
import { useCreateTodo } from "@/lib/api/todos";
import { byDate, type CalendarView as View, days, type ItemKind, KINDS, monthGrid, step, viewRange } from "@/lib/calendar";
import { formatDay, formatLongDay, formatMonth, formatRange, formatTime, type IsoDate } from "@/lib/format";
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
  const [selected, setSelected] = useState<IsoDate | null>(null);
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

  // Phone: a tap shows the day's agenda under the grid; desktop opens the day view.
  const pickDay = (date: IsoDate) => {
    if (window.matchMedia("(min-width: 768px)").matches) navigate({ view: "day", date });
    else setSelected(date);
  };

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

      {isError && <p className="card text-sm text-danger">Couldn’t load the calendar. Try reloading.</p>}

      <div className="grid items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-[18px]">
          {!anchor || !today ? (
            <div className="card h-[520px] animate-pulse" aria-hidden />
          ) : view === "day" ? (
            <>
              <Timeline date={anchor} title={anchor === today ? "Your day" : formatDay(anchor)} showAllDay={false} />
              <Agenda date={anchor} items={(grouped.get(anchor) ?? []).filter((i) => i.kind !== "block")} />
            </>
          ) : (
            <>
              <CalendarGrid
                days={view === "month" ? monthGrid(anchor) : days(range!.start, 7)}
                items={grouped}
                today={today}
                month={view === "month" ? anchor : undefined}
                layout={view}
                onMove={onMove}
                onPickDay={pickDay}
                onCreate={setCreating}
                selected={selected}
              />
              {selected && (
                <div className="md:hidden">
                  <Agenda date={selected} items={grouped.get(selected) ?? []} onAdd={() => setCreating(selected)} />
                </div>
              )}
            </>
          )}
        </div>
        {today && <GoalsPanel today={today} />}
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

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink">
      {children}
    </button>
  );
}

function Agenda({ date, items, onAdd }: { date: IsoDate; items: CalendarItem[]; onAdd?: () => void }) {
  return (
    <section className="card" aria-label={`Agenda for ${formatDay(date)}`}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="heading text-[22px]">{formatLongDay(date)}</h2>
        {onAdd && (
          <button type="button" className="btn btn-ghost" onClick={onAdd}>
            <Plus size={16} aria-hidden /> Add
          </button>
        )}
      </div>
      {items.length ? (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={`${item.kind}${item.ref_id}`} className="flex min-h-11 items-center gap-3 py-1.5 text-[13.5px]">
              <span className={`size-2 shrink-0 rounded-full ${KINDS[item.kind].dot}`} aria-hidden />
              <span className="w-16 shrink-0 text-xs text-muted tabular-nums">{item.time ? formatTime(item.time) : "All day"}</span>
              {item.href ? (
                <Link href={item.href} className={`min-w-0 flex-1 truncate hover:underline ${item.done ? "text-muted line-through" : ""}`}>
                  {item.title}
                </Link>
              ) : (
                <span className={`min-w-0 flex-1 truncate ${item.done ? "text-muted line-through" : ""}`}>{item.title}</span>
              )}
              <span className="shrink-0 text-[11px] text-muted">{item.end_time ? `until ${formatTime(item.end_time)}` : KINDS[item.kind].label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">Nothing planned.</p>
      )}
    </section>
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
  const [time, setTime] = useState("");
  const create = useCreateTodo();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({ title: title.trim(), date, time: time || null }, { onSuccess: () => (toast(`Added to ${formatDay(date)}`), onDone()) });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="To-do">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call Rahul" maxLength={300} required autoFocus data-autofocus />
      </Field>
      <Field label="Time (optional)">
        <TimeField value={time} onChange={setTime} />
      </Field>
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

