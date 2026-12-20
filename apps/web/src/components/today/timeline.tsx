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
import { Plus } from "lucide-react";
import { useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { TimeBlock } from "@/lib/api";
import { useMoveBlock, useTimeBlocks } from "@/lib/api/today";
import { formatMinutes, formatTime, type IsoDate } from "@/lib/format";
import { busyByHour, freeGaps, moveSpan, plannedMinutes, resizeSpan, SNAP, type Span, toMinutes, toTime, visibleHours } from "@/lib/timeline";

import { BlockDialog, KIND_LABEL, KIND_STYLE } from "./block-dialog";

const PX_PER_MIN = 0.8; // 48px an hour
const STEP_PX = SNAP * PX_PER_MIN;

const snap = createSnapModifier(STEP_PX);

/** Arrow keys move a block (or its end) by 15 minutes. */
const keyboardSteps: KeyboardCoordinateGetter = (event, { currentCoordinates }) => {
  if (event.code === "ArrowDown") return { ...currentCoordinates, y: currentCoordinates.y + STEP_PX };
  if (event.code === "ArrowUp") return { ...currentCoordinates, y: currentCoordinates.y - STEP_PX };
  return undefined;
};

type Editing = { block: TimeBlock | null } | null;

/** "Your day" (SPEC 3.1): time blocks and free gaps, drag to move or resize, busy-hours bars above. */
export function Timeline({ date, title = "Your day" }: { date: IsoDate | null; title?: string }) {
  const { data: blocks, isPending, isError } = useTimeBlocks(date);
  const move = useMoveBlock();
  const [editing, setEditing] = useState<Editing>(null);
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
  const open = (block: TimeBlock) => {
    if (!justDragged.current) setEditing({ block });
  };

  const list = blocks ?? [];
  const spans: Span[] = list.map((b) => ({ start: toMinutes(b.start_time), end: toMinutes(b.end_time) }));
  const [from, to] = visibleHours(spans);
  const busy = busyByHour(spans, from, to);
  const gaps = freeGaps(spans, from, to);

  const onDragEnd = ({ active, delta }: DragEndEvent) => {
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 300);
    const { block, mode } = active.data.current as { block: TimeBlock; mode: "move" | "resize" };
    const span = { start: toMinutes(block.start_time), end: toMinutes(block.end_time) };
    const next = (mode === "move" ? moveSpan : resizeSpan)(span, delta.y / PX_PER_MIN);
    if (next.start === span.start && next.end === span.end) return;
    move.mutate(
      { block, start: toTime(next.start), end: toTime(next.end) },
      { onError: (error) => toast(error.message, "error") },
    );
  };

  return (
    <section className="card" aria-labelledby="day-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="day-heading" className="heading text-[25px]">
            {title}
          </h2>
          <p className="text-[12.5px] text-muted">
            Drag a block to move it, or its bottom edge to resize · {formatMinutes(plannedMinutes(spans))} planned
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setEditing({ block: null })} disabled={!date}>
          <Plus size={16} aria-hidden />
          Add block
        </button>
      </div>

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
              {list.map((block) => (
                <Block key={block.id} block={block} from={from} onOpen={() => open(block)} />
              ))}
            </div>
          </div>
        </DndContext>
      )}
      {list.length === 0 && !isPending && !isError && (
        <p className="mt-2 text-center text-sm text-ink-2">Nothing planned yet. Add a block for focus, family or errands.</p>
      )}

      {date && <BlockDialog editing={editing} date={date} onClose={() => setEditing(null)} />}
    </section>
  );
}

function Block({ block, from, onOpen }: { block: TimeBlock; from: number; onOpen: () => void }) {
  const start = toMinutes(block.start_time);
  const end = toMinutes(block.end_time);
  const {
    setNodeRef: moveRef,
    listeners: moveListeners,
    attributes: moveAttributes,
    transform: moveTransform,
    isDragging: moving,
  } = useDraggable({ id: `move:${block.id}`, data: { block, mode: "move" } });
  const {
    setNodeRef: resizeRef,
    listeners: resizeListeners,
    attributes: resizeAttributes,
    transform: resizeTransform,
    isDragging: resizing,
  } = useDraggable({ id: `resize:${block.id}`, data: { block, mode: "resize" } });
  const extra = resizeTransform?.y ?? 0;
  const height = Math.max(SNAP * PX_PER_MIN, (end - start) * PX_PER_MIN + extra) - 4;
  const style = KIND_STYLE[block.kind];
  const dragging = moving || resizing;

  return (
    <div
      className={`absolute inset-x-0 overflow-hidden rounded-[14px] border ${style} ${dragging ? "z-10 shadow-float" : ""}`}
      style={{
        top: (start - from * 60) * PX_PER_MIN + 2,
        height,
        transform: moveTransform ? `translateY(${moveTransform.y}px)` : undefined,
      }}
    >
      <button
        ref={moveRef}
        type="button"
        {...moveListeners}
        {...moveAttributes}
        onClick={onOpen}
        className={`flex h-full w-full cursor-grab touch-none justify-between gap-2 px-3 text-left active:cursor-grabbing ${
          end - start < 45 ? "items-center py-0 text-[12.5px]" : "items-start py-1.5"
        }`}
      >
        <span className="min-w-0">
          <span className={`block truncate font-semibold ${end - start < 45 ? "" : "text-[13.5px]"}`}>{block.title}</span>
          {end - start >= 45 && (
            <span className="block truncate text-[11.5px] opacity-80">
              {KIND_LABEL[block.kind]} · {formatTime(block.start_time)}–{formatTime(block.end_time)}
            </span>
          )}
        </span>
        <span className="text-[11.5px] whitespace-nowrap opacity-80">{formatMinutes(end - start)}</span>
        <span className="sr-only">
          {end - start < 45 && `, ${formatTime(block.start_time)} to ${formatTime(block.end_time)}`}. Press space then arrow keys to move, or Enter to edit.
        </span>
      </button>
      <span
        ref={resizeRef}
        {...resizeListeners}
        {...resizeAttributes}
        role="button"
        aria-label={`Resize ${block.title}: arrow keys change when it ends`}
        className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize touch-none"
      />
    </div>
  );
}
