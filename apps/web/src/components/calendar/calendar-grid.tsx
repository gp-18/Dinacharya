"use client";

import { DndContext, type DragEndEvent, MouseSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import Link from "next/link";
import { useRef } from "react";

import type { CalendarItem } from "@/lib/api";
import { itemKey, KINDS } from "@/lib/calendar";
import { formatDay, formatTime, type IsoDate } from "@/lib/format";

type GridProps = {
  days: IsoDate[];
  items: Map<IsoDate, CalendarItem[]>;
  today: IsoDate;
  /** Month view: the month being shown (other days are dimmed). */
  month?: IsoDate;
  layout: "month" | "week";
  onMove: (item: CalendarItem, date: IsoDate) => void;
  onPickDay: (date: IsoDate) => void;
  onCreate: (date: IsoDate) => void;
  selected: IsoDate | null;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_LIMIT = 4;

/**
 * Month or week grid. Movable items (own to-dos, time blocks) drag to another
 * day with a mouse; a click on a day's empty space starts a new item there.
 */
export function CalendarGrid({ days, items, today, month, layout, onMove, onPickDay, onCreate, selected }: GridProps) {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const justDragged = useRef(false);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 300);
    const item = active.data.current?.item as CalendarItem | undefined;
    const date = over?.id as IsoDate | undefined;
    if (item && date && date !== item.date) onMove(item, date);
  };

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="card overflow-hidden p-0">
        <div className="grid grid-cols-7 border-b border-border bg-surface-2/60" aria-hidden>
          {WEEKDAYS.map((d, i) => (
            <div key={d} className="px-2 py-2 text-[11px] font-semibold tracking-wider text-muted uppercase md:px-3">
              {layout === "week" ? formatDay(days[i]).replace(/^\w+ /, `${d} `) : d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => (
            <DayCell
              key={day}
              day={day}
              items={items.get(day) ?? []}
              today={today}
              dim={month !== undefined && day.slice(0, 7) !== month.slice(0, 7)}
              layout={layout}
              selected={selected === day}
              onPickDay={onPickDay}
              onCreate={(d) => !justDragged.current && onCreate(d)}
            />
          ))}
        </div>
      </div>
    </DndContext>
  );
}

function DayCell({
  day,
  items,
  today,
  dim,
  layout,
  selected,
  onPickDay,
  onCreate,
}: {
  day: IsoDate;
  items: CalendarItem[];
  today: IsoDate;
  dim: boolean;
  layout: "month" | "week";
  selected: boolean;
  onPickDay: (date: IsoDate) => void;
  onCreate: (date: IsoDate) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const isToday = day === today;
  const shown = layout === "month" ? items.slice(0, MONTH_LIMIT) : items;
  const hidden = items.length - shown.length;
  const label = `${formatDay(day)}${isToday ? ", today" : ""}: ${items.length ? `${items.length} ${items.length === 1 ? "item" : "items"}` : "nothing planned"}`;

  return (
    <div
      ref={setNodeRef}
      onClick={(e) => e.target === e.currentTarget && onCreate(day)}
      className={`group relative flex flex-col gap-1 border-r border-b border-border p-1 last:border-r-0 nth-[7n]:border-r-0 md:p-1.5 ${
        layout === "month" ? "min-h-[64px] md:min-h-[104px]" : "min-h-[180px] md:min-h-[420px]"
      } ${isOver ? "bg-tint-sky" : isToday ? "bg-tint-sky/40" : dim ? "bg-surface-2/50" : ""} ${selected ? "ring-2 ring-primary ring-inset" : ""}`}
    >
      <div className="flex items-center justify-between" onClick={(e) => e.target === e.currentTarget && onCreate(day)}>
        <button
          type="button"
          onClick={() => onPickDay(day)}
          aria-label={label}
          className={`grid size-8 min-h-8 place-items-center rounded-full text-[12.5px] font-semibold tabular-nums md:size-7 md:min-h-7 ${
            isToday ? "bg-primary text-on-primary" : dim ? "text-muted hover:bg-surface-2" : "text-ink hover:bg-surface-2"
          }`}
        >
          {Number(day.slice(8))}
        </button>
        {isToday && <span className="hidden text-[10.5px] text-muted md:inline">Today</span>}
      </div>
      {/* Phone: dots only; tap the day for its agenda. */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-0.5 px-1 md:hidden" aria-hidden>
          {items.slice(0, 4).map((item) => (
            <span key={itemKey(item)} className={`size-1.5 rounded-full ${KINDS[item.kind].dot}`} />
          ))}
        </div>
      )}
      <ul className="hidden flex-col gap-1 md:flex">
        {shown.map((item) => (
          <li key={itemKey(item)}>
            <Chip item={item} wrap={layout === "week"} />
          </li>
        ))}
        {hidden > 0 && (
          <li>
            <button type="button" onClick={() => onPickDay(day)} className="px-1.5 text-[11px] font-medium text-muted hover:text-ink">
              +{hidden} more
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function chipText(item: CalendarItem): string {
  return item.time ? `${item.title} ${formatTime(item.time)}` : item.title;
}

function Chip({ item, wrap }: { item: CalendarItem; wrap: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: itemKey(item),
    data: { item },
    disabled: !item.movable,
  });
  const style = transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined;
  const className = `block w-full ${wrap ? "break-words" : "truncate"} rounded-[6px] px-1.5 py-[3px] text-left text-[11px] font-medium ${KINDS[item.kind].chip} ${
    item.done ? "line-through opacity-70" : ""
  } ${item.movable ? "cursor-grab active:cursor-grabbing" : ""} ${isDragging ? "relative z-10 shadow-float" : ""}`;
  const title = `${KINDS[item.kind].label}: ${chipText(item)}${item.movable ? " · drag to move" : ""}`;

  if (!item.movable) {
    return item.href ? (
      <Link href={item.href} className={className} title={title}>
        {chipText(item)}
      </Link>
    ) : (
      <span className={className} title={title}>
        {chipText(item)}
      </span>
    );
  }
  return (
    <span ref={setNodeRef} style={style} className={className} title={title} {...listeners} {...attributes}>
      {chipText(item)}
    </span>
  );
}
