"use client";

import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  type KeyboardCoordinateGetter,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { createSnapModifier, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CalendarDays, Plus, Square, SquareCheck } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";

import { TodoDialog } from "@/components/todos/todo-dialog";
import { toast } from "@/components/ui/toast";
import type { CalendarItem, TimeBlock, Todo } from "@/lib/api";
import { useDay } from "@/lib/api/day";
import { useMoveBlock } from "@/lib/api/today";
import { useUpdateTodo } from "@/lib/api/todos";
import { KINDS } from "@/lib/calendar";
import { type DayEntry, type Lane, lanes, MIN_DRAWN } from "@/lib/day";
import { formatMinutes, formatTime, type IsoDate } from "@/lib/format";
import { busyByHour, freeGaps, moveSpan, resizeSpan, SNAP, toTime, visibleHours } from "@/lib/timeline";
import { useToday } from "@/lib/use-today";

import { BlockDialog, KIND_LABEL, KIND_STYLE } from "./block-dialog";

const PX_PER_MIN = 0.8; // 48px an hour
const STEP_PX = SNAP * PX_PER_MIN;

const snap = createSnapModifier(STEP_PX);

/** Arrow keys move a block (or its end) by 15 minutes. */
const keyboardSteps: KeyboardCoordinateGetter = (event, { currentCoordinates }) => {
  // dnd-kit may scroll the page to follow; the browser's own arrow scroll would add to the move.
  if (event.code === "ArrowDown" || event.code === "ArrowUp") event.preventDefault();
  if (event.code === "ArrowDown") return { ...currentCoordinates, y: currentCoordinates.y + STEP_PX };
  if (event.code === "ArrowUp") return { ...currentCoordinates, y: currentCoordinates.y - STEP_PX };
  return undefined;
};

type Editing = { block: TimeBlock | null } | null;
type Props = {
  date: IsoDate | null;
  /** More buttons beside Add block. */
  actions?: ReactNode;
};

/** "Your day" (SPEC 3.1): blocks, to-dos with a time and calendar items around the free gaps.
 *  Blocks and to-dos drag to move or resize; calendar items open the calendar. */
export function Timeline({ date, actions }: Props) {
  const { entries, allDay, isPending, isError } = useDay(date);
  const today = useToday();
  const move = useMoveBlock();
  const update = useUpdateTodo();
  const [editing, setEditing] = useState<Editing>(null);
  const [todo, setTodo] = useState<Todo | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardSteps,
      // Space picks a block up and drops it; Enter stays free to open the editor.
      keyboardCodes: { start: ["Space"], end: ["Space"], cancel: ["Escape"] },
    }),
  );
  // A drag ends with a click on the block; ignore that one so the editor doesn't open.
  const justDragged = useRef(false);
  const open = ({ source }: DayEntry) => {
    if (justDragged.current) return;
    if (source.type === "block") setEditing({ block: source.block });
    if (source.type === "todo") setTodo(source.todo);
  };

  const [from, to] = visibleHours(entries);
  const busy = busyByHour(entries, from, to);
  const gaps = freeGaps(entries, from, to);
  const columns = lanes(entries);

  const onDragEnd = ({ active, delta }: DragEndEvent) => {
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 300);
    const { entry, mode } = active.data.current as { entry: DayEntry; mode: "move" | "resize" };
    const next = (mode === "move" ? moveSpan : resizeSpan)(entry, delta.y / PX_PER_MIN);
    if (next.start === entry.start && next.end === entry.end) return;
    const onError = (error: Error) => toast(error.message, "error");
    if (entry.source.type === "block") {
      move.mutate({ block: entry.source.block, start: toTime(next.start), end: toTime(next.end) }, { onError });
    } else if (entry.source.type === "todo") {
      const body = mode === "move" ? { time: toTime(next.start) } : { est_minutes: next.end - next.start };
      update.mutate({ todo: entry.source.todo, body }, { onError });
    }
  };

  return (
    <section className="card" aria-labelledby="day-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="day-heading" className="heading text-[25px]">
            Your day
          </h2>
          <p className="text-[12.5px] text-muted">
            Drag a block or to-do to move it, or its bottom edge to resize · {formatMinutes(busy.reduce((sum, m) => sum + m, 0))} planned
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions}
          <button type="button" className="btn btn-ghost" onClick={() => setEditing({ block: null })} disabled={!date}>
            <Plus size={16} aria-hidden />
            Add block
          </button>
        </div>
      </div>

      {allDay.length > 0 && <AllDay items={allDay} />}

      <div aria-label={`Busy hours, ${from}:00 to ${to}:00`} role="img" className="mt-3.5 mb-1 flex h-[46px] items-end gap-1">
        {busy.map((minutes, i) => (
          <div
            key={from + i}
            className={`flex-1 rounded-t-[5px] rounded-b-[2px] ${minutes >= 45 ? "bg-primary" : minutes ? "bg-violet/50" : "bg-border"}`}
            style={{ height: `${Math.max(6, (minutes / 60) * 46)}px` }}
          />
        ))}
      </div>

      {isError ? (
        <p className="py-6 text-sm text-danger">Couldn’t load your day. Try reloading.</p>
      ) : isPending ? (
        <div className="mt-3 h-64 animate-pulse rounded-[16px] bg-surface-2" aria-hidden />
      ) : (
        <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis, snap]} onDragEnd={onDragEnd}>
          <div className="relative mt-3" style={{ height: (to - from) * 60 * PX_PER_MIN }}>
            {Array.from({ length: to - from + 1 }, (_, i) => (
              <div key={i} className="absolute inset-x-0 flex items-start gap-3" style={{ top: i * 60 * PX_PER_MIN }}>
                <span className="w-[54px] -translate-y-2 text-right text-xs text-muted tabular-nums">
                  {from + i < 24 ? formatTime(`${from + i}:00`) : ""}
                </span>
                <span className="mt-px h-px flex-1 bg-border" />
              </div>
            ))}
            <div className="absolute inset-y-0 right-0 left-[66px]">
              {gaps.map((gap) => (
                <div
                  key={gap.start}
                  className="absolute inset-x-0 flex items-center justify-between rounded-[14px] border border-dashed border-border-strong px-3 text-xs text-muted"
                  style={{ top: (gap.start - from * 60) * PX_PER_MIN + 2, height: (gap.end - gap.start) * PX_PER_MIN - 4 }}
                  aria-hidden
                >
                  <span>Free</span>
                  <span>{formatMinutes(gap.end - gap.start)}</span>
                </div>
              ))}
              {entries.map((entry) => {
                const column = columns.get(entry.key) ?? { lane: 0, lanes: 1 };
                return entry.source.type === "item" ? (
                  <FixedEntry key={entry.key} entry={entry} item={entry.source.item} from={from} column={column} />
                ) : (
                  <DragEntry key={entry.key} entry={entry} from={from} column={column} onOpen={() => open(entry)} />
                );
              })}
            </div>
          </div>
        </DndContext>
      )}
      {entries.length === 0 && !isPending && !isError && (
        <p className="mt-2 text-center text-sm text-ink-2">Nothing planned yet. Give a to-do a time, or add a block for focus, family or errands.</p>
      )}

      {date && <BlockDialog editing={editing} date={date} onClose={() => setEditing(null)} />}
      {today && <TodoDialog todo={todo} today={today} onClose={() => setTodo(null)} />}
    </section>
  );
}

/** Birthdays, bills, trips and other things with no time of their own. */
function AllDay({ items }: { items: CalendarItem[] }) {
  return (
    <ul aria-label="All day" className="mt-3 flex flex-wrap gap-1.5">
      {items.map((item) => {
        const className = `chip min-h-11 max-w-full md:min-h-8 ${KINDS[item.kind].chip}`;
        return (
          <li key={`${item.kind}:${item.ref_id}`} className="max-w-full">
            {item.href ? (
              <Link href={item.href} className={`${className} hover:underline`}>
                <span className="truncate">{item.title}</span>
              </Link>
            ) : (
              <span className={className}>
                <span className="truncate">{item.title}</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const range = (e: DayEntry) => `${formatTime(toTime(e.start))}–${formatTime(toTime(e.end))}`;
const isShort = (e: DayEntry) => e.end - e.start < 45;

function look({ source }: DayEntry): { label: string; style: string } {
  if (source.type === "block") return { label: KIND_LABEL[source.block.kind], style: KIND_STYLE[source.block.kind] };
  if (source.type === "item") return { label: KINDS[source.item.kind].label, style: `${KINDS[source.item.kind].chip} border-border-strong` };
  return source.todo.source === "goal"
    ? { label: "From your goals", style: "border-violet/30 bg-tint-lavender text-violet-ink" }
    : { label: "To-do", style: "border-primary/30 bg-tint-sky text-blue-ink" };
}

/** Where an entry is drawn: its time from the top, its column when others overlap it. */
function place(entry: DayEntry, from: number, { lane, lanes: count }: Lane, extra = 0) {
  return {
    top: (entry.start - from * 60) * PX_PER_MIN + 2,
    height: Math.max(MIN_DRAWN, entry.end - entry.start + extra / PX_PER_MIN) * PX_PER_MIN - 4,
    left: `${(lane / count) * 100}%`,
    width: `calc(${100 / count}% - ${lane < count - 1 ? 4 : 0}px)`,
  };
}

const BODY = "flex h-full w-full justify-between gap-2 px-3 text-left";
const bodyLayout = (e: DayEntry) => (isShort(e) ? "items-center py-0 text-[12.5px]" : "items-start py-1.5");

/** `narrow`: shares the row with others, so on a phone the title gets all of it. */
function EntryText({ entry, narrow }: { entry: DayEntry; narrow: boolean }) {
  const { source, done } = entry;
  const Icon = source.type === "item" ? CalendarDays : done ? SquareCheck : Square;
  return (
    <>
      <span className="min-w-0">
        <span className={`flex items-center gap-1.5 font-semibold ${isShort(entry) ? "" : "text-[13.5px]"}`}>
          {source.type !== "block" && <Icon size={13} className="shrink-0" aria-hidden />}
          <span className={`truncate ${done ? "line-through" : ""}`}>{entry.title}</span>
        </span>
        {!isShort(entry) && (
          <span className="block truncate text-[11.5px]">
            {look(entry).label} · {range(entry)}
          </span>
        )}
      </span>
      <span className={`text-[11.5px] whitespace-nowrap ${narrow ? "hidden md:inline" : ""}`}>{formatMinutes(entry.end - entry.start)}</span>
      {isShort(entry) && <span className="sr-only">, {range(entry)}</span>}
    </>
  );
}

/** Something from the calendar: it's changed there, so here it only links to it. */
function FixedEntry({ entry, item, from, column }: { entry: DayEntry; item: CalendarItem; from: number; column: Lane }) {
  return (
    <div className={`absolute overflow-hidden rounded-[14px] border ${look(entry).style}`} style={place(entry, from, column)}>
      <Link href={item.href ?? `/calendar?view=day&date=${item.date}`} className={`${BODY} ${bodyLayout(entry)}`}>
        <EntryText entry={entry} narrow={column.lanes > 1} />
      </Link>
    </div>
  );
}

function DragEntry({ entry, from, column, onOpen }: { entry: DayEntry; from: number; column: Lane; onOpen: () => void }) {
  const {
    setNodeRef: moveRef,
    listeners: moveListeners,
    attributes: moveAttributes,
    transform: moveTransform,
    isDragging: moving,
  } = useDraggable({ id: `move:${entry.key}`, data: { entry, mode: "move" } });
  const {
    setNodeRef: resizeRef,
    listeners: resizeListeners,
    attributes: resizeAttributes,
    transform: resizeTransform,
    isDragging: resizing,
  } = useDraggable({ id: `resize:${entry.key}`, data: { entry, mode: "resize" } });

  return (
    <div
      className={`absolute overflow-hidden rounded-[14px] border ${look(entry).style} ${moving || resizing ? "z-10 shadow-float" : ""}`}
      style={{
        ...place(entry, from, column, resizeTransform?.y),
        transform: moveTransform ? `translateY(${moveTransform.y}px)` : undefined,
      }}
    >
      <button
        ref={moveRef}
        type="button"
        {...moveListeners}
        {...moveAttributes}
        onClick={onOpen}
        className={`${BODY} ${bodyLayout(entry)} cursor-grab touch-none active:cursor-grabbing`}
      >
        <EntryText entry={entry} narrow={column.lanes > 1} />
        <span className="sr-only">. Press space then arrow keys to move, or Enter to edit.</span>
      </button>
      <span
        ref={resizeRef}
        {...resizeListeners}
        {...resizeAttributes}
        role="button"
        aria-label={`Resize ${entry.title}: arrow keys change when it ends`}
        className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize touch-none"
      />
    </div>
  );
}
