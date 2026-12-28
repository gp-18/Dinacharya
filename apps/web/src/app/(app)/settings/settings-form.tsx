"use client";

import { type FormEvent, type ReactNode, useMemo, useState } from "react";

import { ApiError, type ProfileSettings } from "@/lib/api";
import { toSettings, useProfile, useSaveProfile } from "@/lib/api/profile";
import { THEMES } from "@/lib/theme";
import { setTheme } from "@/lib/use-theme";

type Targets = ProfileSettings["targets"];
type Pomodoro = ProfileSettings["pomodoro"];
type NumberField<K extends string> = { key: K; label: string; unit: string; min: number; max: number; step?: number };

type NumericTarget = Exclude<keyof Targets, "bedtime" | "wake_time">;

const TARGET_FIELDS: NumberField<NumericTarget>[] = [
  { key: "water", label: "Water", unit: "glasses", min: 0, max: 40 },
  { key: "steps", label: "Steps", unit: "steps", min: 0, max: 100000, step: 500 },
  { key: "sleep_hours", label: "Sleep", unit: "hours", min: 0, max: 14, step: 0.5 },
  { key: "pages_per_day", label: "Reading", unit: "pages a day", min: 0, max: 1000 },
  { key: "dsa_per_day", label: "DSA", unit: "problems a day", min: 0, max: 50 },
  { key: "hld_minutes", label: "System design", unit: "minutes a day", min: 0, max: 600, step: 5 },
];

const POMODORO_FIELDS: NumberField<keyof Pomodoro>[] = [
  { key: "focus_minutes", label: "Focus", unit: "minutes", min: 5, max: 180 },
  { key: "short_break_minutes", label: "Short break", unit: "minutes", min: 1, max: 60 },
  { key: "long_break_minutes", label: "Long break", unit: "minutes", min: 1, max: 120 },
  { key: "sessions_before_long_break", label: "Long break after", unit: "sessions", min: 1, max: 12 },
];

const THEME_LABELS = { light: "Light", dark: "Dark", system: "Match device" } as const;

type Notify = ProfileSettings["notify"];
const NOTIFY_KINDS: { key: keyof Notify; label: string; hint: string }[] = [
  { key: "todos", label: "Timed to-dos", hint: "10 minutes before" },
  { key: "habits", label: "Habits", hint: "10 minutes before, and a streak of 7+ days at risk at 8 pm" },
  { key: "planning", label: "Planning", hint: "Plan my day, focus blocks, the 1 pm top-three check, Sunday 6 pm planning" },
  { key: "brief", label: "Morning brief", hint: "At wake-up" },
  { key: "manifest", label: "3-6-9", hint: "30 minutes after wake-up, 2 pm and 7 pm, while that session isn’t written" },
  { key: "backup", label: "Weekly backup", hint: "Sundays at 9 pm, all your data as a file on Telegram" },
  { key: "evening", label: "Evening", hint: "Bedtime / Close the day, tonight’s journal" },
  { key: "health", label: "Water", hint: "When you’re behind on glasses" },
  { key: "money", label: "Money", hint: "Bills, savings, month in money, IPO dates" },
  { key: "events", label: "Birthdays and events", hint: "At each event’s reminder time" },
];
const NOTIFY_RULES: { key: keyof Notify; label: string; hint: string }[] = [
  { key: "quiet_hours", label: "Quiet hours", hint: "Bedtime to wake-up: only timed to-dos, events, bills and IPO dates; the rest waits for the morning" },
  { key: "hold_in_focus", label: "Hold during focus", hint: "Reminders that come due during a focus session arrive when it ends" },
];


export function SettingsForm() {
  const { data, error, isPending, refetch } = useProfile();
  if (isPending) return <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading settings" />;
  if (error) {
    return (
      <div className="card flex flex-col items-start gap-3" role="alert">
        <p className="text-sm text-danger">Couldn&apos;t load your settings: {error.message}</p>
        <button type="button" className="btn btn-ghost" onClick={() => refetch()}>
          Try again
        </button>
      </div>
    );
  }
  // Re-mount with fresh state whenever the saved profile changes.
  return <Form key={data.updated_at} initial={toSettings(data)} />;
}

function Form({ initial }: { initial: ProfileSettings }) {
  const [draft, setDraft] = useState(initial);
  const save = useSaveProfile();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const timezones = useMemo(() => withValue(Intl.supportedValuesOf("timeZone"), draft.timezone), [draft.timezone]);

  const set = <K extends keyof ProfileSettings>(key: K, value: ProfileSettings[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setTarget = (key: NumericTarget, value: number) =>
    setDraft((d) => ({ ...d, targets: { ...d.targets, [key]: value } }));
  const setPomodoro = (key: keyof Pomodoro, value: number) =>
    setDraft((d) => ({ ...d, pomodoro: { ...d.pomodoro, [key]: value } }));
  const setNotify = (key: keyof Notify, value: boolean) => setDraft((d) => ({ ...d, notify: { ...d.notify, [key]: value } }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate(draft, { onSuccess: (profile) => setTheme(profile.theme) });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Section title="You">
        <Field label="Name">
          <input className="field" value={draft.display_name} maxLength={80} autoComplete="given-name" onChange={(e) => set("display_name", e.target.value)} />
        </Field>
        <Field label="City" hint="Used for weather, sunrise and sunset. Or turn on Use my location below.">
          <input className="field" value={draft.city} maxLength={80} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field label="Latitude">
          <input className="field" type="number" step="any" min={-90} max={90} required value={draft.lat} onChange={(e) => set("lat", e.target.valueAsNumber)} />
        </Field>
        <Field label="Longitude">
          <input className="field" type="number" step="any" min={-180} max={180} required value={draft.lng} onChange={(e) => set("lng", e.target.valueAsNumber)} />
        </Field>
      </Section>

      <Section title="Time and money">
        <Field label="Time zone">
          <select className="field" value={draft.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {timezones.map((tz) => (
              <option key={tz}>{tz}</option>
            ))}
          </select>
        </Field>
        <Field label="Currency" hint="Three-letter code, e.g. INR.">
          <input
            className="field uppercase"
            value={draft.currency}
            required
            pattern="[A-Za-z]{3}"
            maxLength={3}
            onChange={(e) => set("currency", e.target.value.toUpperCase())}
          />
        </Field>
        <Field label="Week starts on">
          <select className="field" value={draft.week_start} onChange={(e) => set("week_start", Number(e.target.value) as 1 | 7)}>
            <option value={1}>Monday</option>
            <option value={7}>Sunday</option>
          </select>
        </Field>
      </Section>

      <Section title="Daily targets">
        {TARGET_FIELDS.map((f) => (
          <NumberInput key={f.key} field={f} value={draft.targets[f.key]} onChange={(v) => setTarget(f.key, v)} />
        ))}
        <Field label="Wake-up time" hint="Good morning starts here, and your morning brief arrives then.">
          <input
            className="field"
            type="time"
            required
            value={(draft.targets.wake_time ?? "07:00").slice(0, 5)}
            onChange={(e) => setDraft((d) => ({ ...d, targets: { ...d.targets, wake_time: e.target.value } }))}
          />
        </Field>
        <Field label="Bedtime">
          <input
            className="field"
            type="time"
            required
            value={(draft.targets.bedtime ?? "23:00").slice(0, 5)}
            onChange={(e) => setDraft((d) => ({ ...d, targets: { ...d.targets, bedtime: e.target.value } }))}
          />
        </Field>
      </Section>

      <Section title="Pomodoro">
        {POMODORO_FIELDS.map((f) => (
          <NumberInput key={f.key} field={f} value={draft.pomodoro[f.key]} onChange={(v) => setPomodoro(f.key, v)} />
        ))}
      </Section>

      <Section title="Planning">
        <Field label="Job-switch target date" hint="Drives the countdown on Today and Interview prep.">
          <input className="field" type="date" required value={draft.apply_target_date} onChange={(e) => set("apply_target_date", e.target.value)} />
        </Field>
        <Field label={`Focus capacity: ${Math.round(draft.focus_capacity_ratio * 100)}%`} hint="Share of free time you can really spend on focused work.">
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={draft.focus_capacity_ratio}
            onChange={(e) => set("focus_capacity_ratio", e.target.valueAsNumber)}
            className="h-11 w-full accent-[var(--primary)]"
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
          <input
            type="checkbox"
            checked={draft.best_hours_on}
            onChange={(e) => set("best_hours_on", e.target.checked)}
            className="size-5 accent-[var(--primary)]"
          />
          <span className="text-sm text-ink">Schedule hard work in my best focus hours</span>
        </label>
      </Section>

      <Section title="What to send">
        {[...NOTIFY_KINDS, ...NOTIFY_RULES].map((k) => (
          <label key={k.key} className="flex min-h-11 items-start gap-3 py-1">
            <input
              type="checkbox"
              checked={draft.notify[k.key]}
              onChange={(e) => setNotify(k.key, e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-ink">{k.label}</span>
              <span className="text-[12.5px] text-muted">{k.hint}</span>
            </span>
          </label>
        ))}
      </Section>

      <Section title="Appearance">
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Theme</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <label
                key={t}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm has-checked:border-primary has-checked:bg-tint-sky"
              >
                <input type="radio" name="theme" value={t} checked={draft.theme === t} onChange={() => set("theme", t)} className="accent-[var(--primary)]" />
                {THEME_LABELS[t]}
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-3 rounded-full border border-border bg-surface-raised px-3 py-2 shadow-float md:bottom-4">
        <button type="submit" className="btn btn-primary" disabled={!dirty || save.isPending}>
          {save.isPending ? "Saving…" : "Save changes"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={!dirty || save.isPending} onClick={() => setDraft(initial)}>
          Discard
        </button>
        <p aria-live="polite" className="text-sm">
          {save.isError ? (
            <span className="text-danger">{save.error instanceof ApiError ? save.error.message : "Couldn't save. Check your connection."}</span>
          ) : save.isSuccess && !dirty ? (
            <span className="text-green">Saved</span>
          ) : dirty ? (
            <span className="text-muted">Unsaved changes</span>
          ) : null}
        </p>
      </div>
    </form>
  );
}

function withValue(list: string[], value: string): string[] {
  return value && !list.includes(value) ? [value, ...list] : list;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="heading mb-4 text-2xl">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

function NumberInput<K extends string>({ field, value, onChange }: { field: NumberField<K>; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={field.label} hint={field.unit}>
      <input
        className="field"
        type="number"
        inputMode="decimal"
        required
        min={field.min}
        max={field.max}
        step={field.step ?? 1}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </Field>
  );
}
