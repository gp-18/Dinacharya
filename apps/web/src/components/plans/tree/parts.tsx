"use client";

import { Minus, Plus } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { isRupees } from "@/lib/format";
import { nudge } from "@/lib/week-plan";

/** What the open box asks, with where it is in the tree above it. */
export function PanelHeading({ path, children }: { path: string; children: ReactNode }) {
  return (
    <>
      <p className="text-[13px] text-muted">{path}</p>
      <h2 id="plan-panel-heading" className="heading mt-1 text-[25px] leading-tight text-balance text-ink md:text-[30px]">
        {children}
      </h2>
    </>
  );
}

/** "Your monthly goal: 2 problems daily": why a row is here. */
export function Because({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="text-[13px] leading-snug text-ink-2">
      {label} <span className="font-semibold text-ink">{children}</span>
    </p>
  );
}

type AddLineProps = { id?: string; label: string; placeholder: string; onAdd: (title: string, done: () => void) => void; busy: boolean };

/** One line to type a goal or a task into. */
export function AddLine({ id, label, placeholder, onAdd, busy }: AddLineProps) {
  const [title, setTitle] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = title.trim();
    if (value && !busy) onAdd(value, () => setTitle(""));
  };
  return (
    <form onSubmit={submit} className="mt-2 flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">{label}</span>
        <input id={id} className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} maxLength={300} />
      </label>
      <button type="submit" className="btn btn-primary shrink-0" disabled={!title.trim() || busy}>
        Add
      </button>
    </form>
  );
}

const SAVE_AFTER = 600;

type AmountProps = { value: number; label: string; unit: string | null; disabled?: boolean; onSave: (value: number, settled: () => void) => void };

/** An amount with − and +, or typed. It saves itself shortly after the last change. */
export function Amount({ value, label, unit, disabled = false, onSave }: AmountProps) {
  /** What was typed or tapped and isn't saved yet. */
  const [draft, setDraft] = useState<string | null>(null);
  const waiting = useRef<{ timer: number; run: () => void } | null>(null);
  const shown = draft ?? String(value);
  const step = isRupees(unit) ? 100 : 1;

  const change = (text: string) => {
    setDraft(text);
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
    const next = Number(text);
    if (text.trim() === "" || !(next >= 0)) return;
    const run = () => {
      waiting.current = null;
      const settled = () => setDraft((now) => (now === text ? null : now));
      if (next === value) settled();
      else onSave(next, settled);
    };
    waiting.current = { timer: window.setTimeout(run, SAVE_AFTER), run };
  };
  const by = (delta: number) => change(String(nudge(Number(shown) || 0, delta)));

  // Closing the box right after a tap still saves it.
  useEffect(
    () => () => {
      if (!waiting.current) return;
      window.clearTimeout(waiting.current.timer);
      waiting.current.run();
    },
    [],
  );

  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={label}>
      <Round label={`Less: ${label}`} onClick={() => by(-step)} disabled={disabled || (Number(shown) || 0) <= 0}>
        <Minus size={16} aria-hidden />
      </Round>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        aria-label={label}
        value={shown}
        disabled={disabled}
        onChange={(e) => change(e.target.value)}
        onBlur={() => shown.trim() === "" && setDraft(null)}
        style={{ width: `${Math.max(3, shown.length + 1.5)}ch` }}
        className="h-11 rounded-[10px] bg-transparent text-center text-[17px] font-semibold text-ink tabular-nums hover:bg-surface-2 focus:bg-surface-2"
      />
      <Round label={`More: ${label}`} onClick={() => by(step)} disabled={disabled}>
        <Plus size={16} aria-hidden />
      </Round>
    </div>
  );
}

function Round({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-11 shrink-0 place-items-center rounded-full border border-border-strong bg-surface text-ink-2 transition-colors enabled:hover:border-primary enabled:hover:text-primary disabled:opacity-40"
    >
      {children}
    </button>
  );
}
