"use client";

import { Check } from "lucide-react";
import { type CSSProperties, useState } from "react";

import { buzz } from "@/lib/haptics";

const BITS = ["var(--accent-green)", "var(--accent-amber)", "var(--primary)", "var(--accent-coral)", "var(--accent-violet)", "var(--accent-sky)"];

/**
 * A 44px tick target with a 22px box that pops when checked. With `cheer`,
 * ticking it also fires a small burst with that word (e.g. "Nice!").
 */
export function CheckButton({ checked, label, onToggle, cheer }: { checked: boolean; label: string; onToggle: () => void; cheer?: string }) {
  const [burst, setBurst] = useState(0);
  const toggle = () => {
    if (!checked) buzz();
    if (!checked && cheer) setBurst((n) => n + 1);
    onToggle();
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={checked}
      aria-label={label}
      className="relative grid size-11 shrink-0 place-items-center rounded-full"
    >
      <span
        key={String(checked)}
        className={`grid size-[22px] place-items-center rounded-[7px] border-[1.5px] ${
          checked ? "pop border-green bg-green text-on-primary" : "border-border-strong bg-surface"
        }`}
      >
        {checked && <Check size={14} strokeWidth={3} aria-hidden />}
      </span>
      {burst > 0 && checked && (
        <span key={burst} className="burst" aria-hidden onAnimationEnd={(e) => e.target === e.currentTarget.firstChild && setBurst(0)}>
          <span className="burst-word">{cheer}</span>
          {BITS.map((colour, i) => {
            const angle = (i / BITS.length) * 2 * Math.PI;
            const style = { background: colour, "--dx": `${Math.cos(angle) * 22}px`, "--dy": `${Math.sin(angle) * 22}px` } as CSSProperties;
            return <span key={i} className="burst-bit" style={style} />;
          })}
        </span>
      )}
    </button>
  );
}
