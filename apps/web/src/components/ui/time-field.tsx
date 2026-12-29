"use client";

import { Clock3 } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef } from "react";

import { type Clock, minuteOptions, moveIndex, parseClock, timeLabel, toTime, typeAhead } from "@/lib/picker";

import { Popover } from "./popover";
import { usePopover } from "./use-popover";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const START: Clock = { hour: 9, minute: 0, pm: false };

type Props = {
  /** "19:30", or empty when no time is set. */
  value: string;
  onChange: (value: string) => void;
  /** Minutes between choices. */
  step?: number;
  /** A required time has no Clear button. */
  required?: boolean;
  /** Shown while no time is set. */
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
};

/** A time of day, picked from hour, minute and am/pm columns. */
export function TimeField({ value, onChange, step = 1, required, placeholder = "Pick a time", className = "field", "aria-label": ariaLabel }: Props) {
  const pop = usePopover();
  const text = timeLabel(value);
  const clock = parseClock(value);
  const set = (part: Partial<Clock>) => onChange(toTime({ ...(clock ?? START), ...part }));

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={pop.anchor !== null}
        aria-label={ariaLabel && `${ariaLabel}: ${text || placeholder}`}
        className={`picker ${className}`}
        {...pop.trigger}
      >
        <span className={`min-w-0 flex-1 truncate ${text ? "" : "text-muted"}`}>{text || placeholder}</span>
        <Clock3 size={16} aria-hidden className="picker-icon" />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.dismissed}>
          {(label) => (
            <div
              role="dialog"
              aria-label={label || "Pick a time"}
              className="flex min-h-0 w-full flex-1 flex-col p-3 md:w-[248px]"
              onKeyDown={(e) => {
                if (e.key !== "Enter" || (e.target as HTMLElement).tagName === "BUTTON") return;
                e.preventDefault();
                pop.close();
              }}
            >
              <div className="flex h-60 min-h-0 gap-1.5">
                <Column label="Hour" options={HOURS} selected={clock?.hour} fallback={START.hour} onPick={(hour) => set({ hour })} first />
                <Column
                  label="Minute"
                  options={minuteOptions(step, clock?.minute)}
                  selected={clock?.minute}
                  fallback={START.minute}
                  onPick={(minute) => set({ minute })}
                  format={(m) => String(m).padStart(2, "0")}
                />
                <Column label="am or pm" options={[0, 1]} selected={clock ? Number(clock.pm) : undefined} fallback={0} onPick={(pm) => set({ pm: pm === 1 })} format={(p) => (p ? "pm" : "am")} />
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                {value && !required ? (
                  <button
                    type="button"
                    className="picker-action text-muted"
                    onClick={() => {
                      pop.close();
                      onChange("");
                    }}
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className="picker-action text-primary" onClick={pop.close}>
                  Done
                </button>
              </div>
            </div>
          )}
        </Popover>
      )}
    </>
  );
}

function Column({
  label,
  options,
  selected,
  fallback,
  onPick,
  format = String,
  first,
}: {
  label: string;
  options: number[];
  selected?: number;
  /** Where the keyboard starts while nothing is chosen. */
  fallback: number;
  onPick: (value: number) => void;
  format?: (value: number) => string;
  /** Takes the keyboard when the picker opens. */
  first?: boolean;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const opened = useRef(false);
  const id = useId();
  const index = options.indexOf(selected ?? fallback);

  useEffect(() => {
    const list = ref.current;
    const item = list?.children[index] as HTMLElement | undefined;
    if (!list || !item) return;
    // Open with the current choice in the middle; after that move only as far as needed.
    if (opened.current) item.scrollIntoView({ block: "nearest" });
    else list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
    if (first && !opened.current) list.focus({ preventScroll: true });
    opened.current = true;
  }, [index, first]);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = e.key === "ArrowLeft" ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling;
      (next as HTMLElement | null)?.focus();
      return;
    }
    let next = moveIndex(e.key, index, options.length);
    if (next === null && e.key.length === 1 && e.key !== " ") {
      typed.current = { text: e.timeStamp - typed.current.at < 900 ? typed.current.text + e.key : e.key, at: e.timeStamp };
      const labels = options.map(format);
      // "11" means 11, not "the second one starting with 1".
      const exact = labels.indexOf(typed.current.text.padStart(labels[0].length, "0"));
      next = exact >= 0 ? exact : typeAhead(labels, typed.current.text, index);
    }
    if (next === null || next < 0) return;
    e.preventDefault();
    onPick(options[next]);
  };

  return (
    <ul
      ref={ref}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${index}`}
      onKeyDown={onKeyDown}
      className="picker-column"
    >
      {options.map((o, i) => (
        <li key={o} id={`${id}-${i}`} role="option" aria-selected={o === selected} className="picker-cell h-11 shrink-0 md:h-10" onClick={() => onPick(o)}>
          {format(o)}
        </li>
      ))}
    </ul>
  );
}
