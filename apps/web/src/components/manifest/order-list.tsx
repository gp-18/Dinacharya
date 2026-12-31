"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, type UniqueIdentifier, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useState } from "react";

import type { Manifestation } from "@/lib/api/manifest";
import { inOrder } from "@/lib/manifest";

/** Put the manifestations in my own order: drag the handle, or use the arrows. Every move is
 *  saved; `onOrder` calls `undo` when that fails. */
export function OrderList({ entries, onOrder }: { entries: Manifestation[]; onOrder: (ids: string[], undo: () => void) => void }) {
  // Kept here as well as in the query cache, so a dropped row doesn't jump back for a frame.
  const [ids, setIds] = useState(() => entries.map((m) => m.id));
  const rows = inOrder(entries, ids);
  const order = rows.map((m) => m.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= order.length || from === to) return;
    const next = arrayMove(order, from, to);
    setIds(next);
    onOrder(next, () => setIds(order));
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) move(order.indexOf(String(active.id)), order.indexOf(String(over.id)));
  };
  const place = (id: UniqueIdentifier) => `${order.indexOf(String(id)) + 1} of ${order.length}`;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: "Press Space to pick it up, the up and down arrows to move it, Space again to drop it, or Escape to cancel." },
        announcements: {
          onDragStart: ({ active }) => `Picked up number ${place(active.id)}.`,
          onDragOver: ({ over }) => (over ? `Now at ${place(over.id)}.` : undefined),
          onDragEnd: ({ over }) => (over ? `Dropped at ${place(over.id)}.` : "Dropped."),
          onDragCancel: () => "Cancelled. It’s back where it was.",
        },
      }}
    >
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-2">
          {rows.map((m, i) => (
            <OrderRow key={m.id} entry={m} index={i} last={i === rows.length - 1} onMove={(by) => move(i, i + by)} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function OrderRow({ entry, index, last, onMove }: { entry: Manifestation; index: number; last: boolean; onMove: (by: -1 | 1) => void }) {
  const still = useReducedMotion();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const place = index + 1;
  const arrow = "grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 disabled:opacity-30";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition: still ? undefined : transition }}
      className={`flex items-center rounded-[16px] border py-1 pr-1 ${entry.manifested_at ? "border-green bg-tint-sage" : "border-border bg-surface"} ${isDragging ? "relative z-10 shadow-float" : ""}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className={`grid h-12 w-11 shrink-0 touch-none place-items-center text-muted hover:text-ink ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
        {...attributes}
        {...listeners}
        aria-label={`Drag number ${place}`}
      >
        <GripVertical size={18} aria-hidden />
      </button>
      <span className="w-6 shrink-0 text-[13px] font-semibold text-muted tabular-nums">{place}</span>
      <p className="line-clamp-2 min-w-0 flex-1 text-[14px] break-words text-ink">{entry.body}</p>
      <button type="button" className={arrow} onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move number ${place} up`}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" className={arrow} onClick={() => onMove(1)} disabled={last} aria-label={`Move number ${place} down`}>
        <ArrowDown size={16} aria-hidden />
      </button>
    </li>
  );
}
