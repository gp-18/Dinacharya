import { Check } from "lucide-react";

/** A 44px tick target with a 22px box that pops when checked. */
export function CheckButton({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={checked}
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center rounded-full"
    >
      <span
        key={String(checked)}
        className={`grid size-[22px] place-items-center rounded-[7px] border-[1.5px] ${
          checked ? "pop border-green bg-green text-on-primary" : "border-border-strong bg-surface"
        }`}
      >
        {checked && <Check size={14} strokeWidth={3} aria-hidden />}
      </span>
    </button>
  );
}
