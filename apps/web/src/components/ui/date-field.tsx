"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { monthGrid } from "@/lib/calendar";
import { addMonths, formatLongDay, formatMonth, type IsoDate, parseDate } from "@/lib/format";
import { clampDate, moveDay } from "@/lib/picker";
import { useToday } from "@/lib/use-today";

import { Popover } from "./popover";
import { usePopover } from "./use-popover";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YEARS = 12;

const shortDay = (iso: IsoDate) =>
  parseDate(iso).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

type Props = {
  /** "2026-12-19", or "2026-12" with `by="month"`. Empty when nothing is chosen. */
  value: string;
  onChange: (value: string) => void;
  by?: "day" | "month";
  min?: IsoDate;
  max?: IsoDate;
  /** A required date has no Clear button. */
  required?: boolean;
  className?: string;
  "aria-label"?: string;
};

/** A date (or month) with the app's own calendar. */
export function DateField({ value, onChange, by = "day", min, max, required, className = "field", "aria-label": ariaLabel }: Props) {
  const pop = usePopover();
  const text = !value ? "" : by === "month" ? formatMonth(`${value}-01`) : shortDay(value);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={pop.anchor !== null}
        aria-label={ariaLabel && `${ariaLabel}: ${text || "not set"}`}
        className={`picker ${className}`}
        {...pop.trigger}
      >
        <span className={`min-w-0 flex-1 truncate ${text ? "" : "text-muted"}`}>{text || (ariaLabel ?? "Pick a date")}</span>
        <CalendarDays size={16} aria-hidden className="picker-icon" />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.dismissed}>
          {(label) => (
            <Calendar
              label={label}
              value={value && by === "month" ? `${value}-01` : value}
              by={by}
              min={min}
              max={max}
              required={required}
              onPick={(iso) => {
                pop.close();
                onChange(by === "month" ? iso.slice(0, 7) : iso);
              }}
            />
          )}
        </Popover>
      )}
    </>
  );
}

type CalendarProps = Pick<Props, "min" | "max" | "required"> & { label: string; value: string; by: "day" | "month"; onPick: (iso: string) => void };

function Calendar({ label, value, by, min, max, required, onPick }: CalendarProps) {
  const today = useToday() ?? "2026-01-01";
  const [day, setDay] = useState<IsoDate>(() => clampDate(value || today, min, max));
  const [view, setView] = useState<"days" | "months" | "years">(by === "month" ? "months" : "days");
  const grid = useRef<HTMLDivElement>(null);
  // Only a key press moves the keyboard focus to the new day; the arrows at the top keep theirs.
  const follow = useRef(true);

  useEffect(() => {
    if (follow.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    follow.current = false;
  }, [day, view]);

  const year = Number(day.slice(0, 4));
  const firstYear = year - (year % YEARS);
  const outside = (from: IsoDate, to: IsoDate) => Boolean((min && to < min) || (max && from > max));
  const step = view === "days" ? 1 : view === "months" ? 12 : 12 * YEARS;
  const turn = (by: number) => setDay(clampDate(addMonths(day, by * step), min, max));
  const title = view === "days" ? formatMonth(day) : view === "months" ? String(year) : `${firstYear} – ${firstYear + YEARS - 1}`;
  const open = (next: "days" | "months" | "years") => {
    follow.current = true;
    setView(next);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const next =
      view === "days"
        ? moveDay(e.key, day)
        : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key]
          ? addMonths(day, { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key]! * (view === "months" ? 1 : 12))
          : null;
    if (!next) return;
    e.preventDefault();
    follow.current = true;
    setDay(clampDate(next, min, max));
  };

  return (
    <div role="dialog" aria-label={label || "Pick a date"} className="w-full p-3 md:w-[308px]">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="picker-step" aria-label="Earlier" onClick={() => turn(-1)}>
          <ChevronLeft size={18} aria-hidden />
        </button>
        <button
          type="button"
          aria-live="polite"
          disabled={view === "years"}
          onClick={() => open(view === "days" ? "months" : "years")}
          className="heading min-h-11 rounded-full px-4 text-[21px] leading-none text-ink enabled:hover:bg-row-active"
        >
          {title}
        </button>
        <button type="button" className="picker-step" aria-label="Later" onClick={() => turn(1)}>
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>

      <div ref={grid} onKeyDown={onKeyDown}>
        {view === "days" && (
          <div className="grid grid-cols-7 justify-items-center">
            {WEEKDAYS.map((d) => (
              <span key={d} aria-hidden className="grid h-8 place-items-center text-[11.5px] font-semibold text-muted">
                {d}
              </span>
            ))}
            {monthGrid(day).map((iso) => (
              <button
                key={iso}
                type="button"
                tabIndex={iso === day ? 0 : -1}
                disabled={outside(iso, iso)}
                aria-label={formatLongDay(iso)}
                aria-pressed={iso === value}
                aria-current={iso === today ? "date" : undefined}
                onClick={() => onPick(iso)}
                className={`picker-cell size-11 md:size-10 ${iso.slice(0, 7) === day.slice(0, 7) ? "" : "!text-muted"}`}
              >
                {Number(iso.slice(8))}
              </button>
            ))}
          </div>
        )}
        {view === "months" && (
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS.map((name, i) => {
              const iso = `${day.slice(0, 4)}-${String(i + 1).padStart(2, "0")}-01`;
              return (
                <button
                  key={name}
                  type="button"
                  tabIndex={iso.slice(0, 7) === day.slice(0, 7) ? 0 : -1}
                  disabled={outside(iso, `${iso.slice(0, 8)}31`)}
                  aria-label={formatMonth(iso)}
                  aria-pressed={iso.slice(0, 7) === value.slice(0, 7)}
                  aria-current={iso.slice(0, 7) === today.slice(0, 7) ? "date" : undefined}
                  onClick={() => {
                    if (by === "month") return onPick(iso);
                    setDay(clampDate(iso, min, max));
                    open("days");
                  }}
                  className="picker-cell h-12"
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
        {view === "years" && (
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: YEARS }, (_, i) => firstYear + i).map((y) => (
              <button
                key={y}
                type="button"
                tabIndex={y === year ? 0 : -1}
                disabled={outside(`${y}-01-01`, `${y}-12-31`)}
                aria-pressed={String(y) === value.slice(0, 4)}
                aria-current={String(y) === today.slice(0, 4) ? "date" : undefined}
                onClick={() => {
                  setDay(clampDate(`${y}${day.slice(4, 8)}01`, min, max));
                  open("months");
                }}
                className="picker-cell h-12"
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        {value && !required ? (
          <button type="button" className="picker-action text-muted" onClick={() => onPick("")}>
            Clear
          </button>
        ) : (
          <span />
        )}
        {!outside(today, today) && (
          <button type="button" className="picker-action text-primary" onClick={() => onPick(today)}>
            {by === "month" ? "This month" : "Today"}
          </button>
        )}
      </div>
    </div>
  );
}
