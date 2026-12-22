"use client";

import { Check, Eye, EyeOff, type LucideIcon } from "lucide-react";
import { type InputHTMLAttributes, useState } from "react";

type FieldProps = { label: string; hint?: string; icon?: LucideIcon } & InputHTMLAttributes<HTMLInputElement>;

/** A labelled input for the auth forms, with an optional leading icon. */
export function AuthField({ label, hint, icon: Icon, ...input }: FieldProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-2">{label}</span>
      <span className="relative block">
        {Icon && <Icon size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />}
        <input className={`field ${Icon ? "pl-10" : ""}`} {...input} />
      </span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

/** A password input with a show/hide button. */
export function PasswordField({ label, hint, icon: Icon, ...input }: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={input.id ?? input.name} className="text-[13px] font-medium text-ink-2">
        {label}
      </label>
      <span className="relative block">
        {Icon && <Icon size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />}
        <input id={input.id ?? input.name} className={`field pr-12 ${Icon ? "pl-10" : ""}`} {...input} type={shown ? "text" : "password"} />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute top-0 right-0 grid size-11 place-items-center rounded-[12px] text-muted hover:text-ink"
        >
          {shown ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
        </button>
      </span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

/** Ticks that turn green as the new password meets each rule. */
export function PasswordChecks({ checks }: { checks: { label: string; ok: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Password rules">
      {checks.map(({ label, ok }) => (
        <li key={label} className={`flex items-center gap-1.5 text-[12.5px] transition-colors ${ok ? "text-green-ink" : "text-muted"}`}>
          <span
            className={`grid size-4 place-items-center rounded-full border transition-colors ${ok ? "pop border-green bg-green text-on-primary" : "border-border-strong"}`}
          >
            {ok && <Check size={11} strokeWidth={3} aria-hidden />}
          </span>
          {label}
          <span className="sr-only">{ok ? "(done)" : "(not yet)"}</span>
        </li>
      ))}
    </ul>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-[12px] bg-tint-peach px-3 py-2 text-sm text-danger">
      {message}
    </p>
  ) : null;
}
