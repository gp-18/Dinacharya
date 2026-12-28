"use client";

import {
  Check,
  ChevronDown,
  Flame,
  Pencil,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import {
  type Manifestation,
  type ManifestDay,
  useAddManifestation,
  useDeleteManifestation,
  useManifest,
  useManifestations,
  useUpdateManifestation,
  useWriteManifestDay,
} from "@/lib/api/manifest";
import { formatDay, formatLongDay } from "@/lib/format";
import {
  matches,
  type Part,
  partAt,
  PARTS,
  slots,
  TOTAL,
  toLines,
  writtenCount,
} from "@/lib/manifest";
import { isQueued } from "@/lib/outbox";
import { useMedia, WIDE } from "@/lib/use-media";
import { useNow } from "@/lib/use-now";

const TINT: Record<Part, string> = {
  morning: "bg-tint-sand",
  afternoon: "bg-tint-sky",
  evening: "bg-tint-lavender",
};
type SaveState = "idle" | "saving" | "saved" | "offline" | "error";
/** A timestamp's calendar day on this device (YYYY-MM-DD). */
const localDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA");

/** Manifestation (SPEC 3.18): today's 3-6-9, and everything you want to manifest. */
export function ManifestView() {
  const overview = useManifest();
  const today = overview.data?.today;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="eyebrow">
          {today ? formatLongDay(today.date) : "Manifestation"}
        </p>
        <h1 className="heading text-4xl text-ink md:text-[42px]">
          Manifestation
        </h1>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
          Write what you want as if it’s already yours. Then make today’s line
          stick with 3-6-9.
        </p>
      </header>

      {overview.isError ? (
        <section className="card">
          <p className="text-sm text-danger">
            Couldn’t load today’s 3-6-9. Check your connection and reload.
          </p>
        </section>
      ) : !overview.data || !today ? (
        <div
          className="card h-80 animate-pulse"
          aria-busy="true"
          aria-label="Loading 3-6-9"
        />
      ) : (
        // Keyed by day: after midnight the page starts a fresh day.
        <ThreeSixNine
          key={today.date}
          day={today}
          streak={overview.data.streak}
          best={overview.data.best_streak}
          recent={overview.data.recent}
        />
      )}

      <Manifestations />
    </div>
  );
}

// ---------- 3-6-9 ----------

/** Saves `value` 700 ms after it last changed, and at once when the page hides or unmounts. */
function useAutosave<T>(value: T, save: (v: T) => void, delay = 700) {
  // `sent` is what was last saved (or loaded): an unchanged value is never saved again.
  const box = useRef({
    value,
    save,
    pending: false,
    sent: JSON.stringify(value),
  });
  // The latest save function, without restarting the timer on every render.
  useEffect(() => {
    box.current.save = save;
  });
  useEffect(() => {
    const b = box.current;
    b.value = value;
    b.pending = JSON.stringify(value) !== b.sent;
    if (!b.pending) return;
    const timer = window.setTimeout(() => {
      b.pending = false;
      b.sent = JSON.stringify(b.value);
      b.save(b.value);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  useEffect(() => {
    const b = box.current;
    const flush = () => {
      if (b.pending) {
        b.pending = false;
        b.sent = JSON.stringify(b.value);
        b.save(b.value);
      }
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);
}

function ThreeSixNine({
  day,
  streak,
  best,
  recent,
}: {
  day: ManifestDay;
  streak: number;
  best: number;
  recent: { date: string; written: number }[];
}) {
  const now = useNow();
  const current = now ? partAt(now.getHours()) : null;
  const write = useWriteManifestDay();
  const [affirmation, setAffirmation] = useState(day.affirmation);
  const [lines, setLines] = useState<Record<Part, string[]>>({
    morning: slots(day.morning, 3),
    afternoon: slots(day.afternoon, 6),
    evening: slots(day.evening, 9),
  });
  const [state, setState] = useState<SaveState>("idle");
  // On a phone only the current session starts open; the others fold to one line.
  const wide = useMedia(WIDE);
  const [unfolded, setUnfolded] = useState<Partial<Record<Part, boolean>>>({});
  const isOpen = (key: Part) =>
    unfolded[key] ?? (wide || current === null || current === key);

  const save = (body: Parameters<typeof write.mutate>[0]["body"]) => {
    setState("saving");
    write.mutate(
      { day: day.date, body },
      {
        onSuccess: (result) => setState(isQueued(result) ? "offline" : "saved"),
        onError: (error) => {
          setState("error");
          toast(error.message, "error");
        },
      },
    );
  };
  useAutosave(affirmation, (value) => save({ affirmation: value.trim() }));
  useAutosave(lines, (value) =>
    save({
      morning: toLines(value.morning),
      afternoon: toLines(value.afternoon),
      evening: toLines(value.evening),
    }),
  );

  const total = PARTS.reduce(
    (sum, p) => sum + Math.min(writtenCount(lines[p.key]), p.goal),
    0,
  );
  const chosen = affirmation.trim() !== "";

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="t369">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="t369" className="heading text-[25px]">
            Today’s 3-6-9
          </h2>
          <p className="text-[13px] text-ink-2">
            One line, written 3 times in the morning, 6 in the afternoon and 9
            in the evening.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span
            className="chip bg-tint-peach text-ink"
            title={`Best: ${best} days`}
          >
            <Flame size={13} aria-hidden className="text-danger" /> {streak} day
            {streak === 1 ? "" : "s"} in a row
          </span>
          <SaveNote state={state} />
        </div>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">Today’s line</span>
        <input
          className="field text-[16px]"
          value={affirmation}
          onChange={(e) => setAffirmation(e.target.value)}
          placeholder="I am calm, healthy and I get the offer I want."
          maxLength={300}
          autoComplete="off"
        />
        <span className="text-[12px] text-muted">
          Present tense, as if it’s already true. Keep the same line all day.
        </span>
      </label>

      <div>
        <div className="mb-1.5 flex justify-between text-[12.5px] text-ink-2">
          <span>
            {total} of {TOTAL} written
          </span>
          {total === TOTAL && (
            <span className="font-semibold text-green">Done for today ✓</span>
          )}
        </div>
        <ProgressBar
          percent={(total / TOTAL) * 100}
          label="Today’s 3-6-9 progress"
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {PARTS.map((p) => (
          <SessionCard
            key={p.key}
            part={p}
            values={lines[p.key]}
            affirmation={affirmation}
            disabled={!chosen}
            now={current === p.key}
            open={isOpen(p.key)}
            foldable={!wide}
            onToggle={() =>
              setUnfolded((all) => ({ ...all, [p.key]: !isOpen(p.key) }))
            }
            onChange={(values) =>
              setLines((all) => ({ ...all, [p.key]: values }))
            }
          />
        ))}
      </div>

      <RecentDots recent={recent} today={day.date} todayWritten={total} />
    </section>
  );
}

function SaveNote({ state }: { state: SaveState }) {
  const text = {
    idle: "",
    saving: "Saving…",
    saved: "Saved",
    offline: "Saved offline · sent when you’re back",
    error: "Not saved",
  }[state];
  return (
    <span
      aria-live="polite"
      className={state === "error" ? "text-danger" : "text-muted"}
    >
      {text}
    </span>
  );
}

function SessionCard({
  part,
  values,
  affirmation,
  disabled,
  now,
  open,
  foldable,
  onToggle,
  onChange,
}: {
  part: (typeof PARTS)[number];
  values: string[];
  affirmation: string;
  disabled: boolean;
  now: boolean;
  open: boolean;
  foldable: boolean;
  onToggle: () => void;
  onChange: (values: string[]) => void;
}) {
  const count = writtenCount(values);
  const done = count >= part.goal;
  return (
    <fieldset
      className={`rounded-[16px] p-3.5 ${TINT[part.key]} ${now ? "ring-2 ring-primary" : ""}`}
    >
      <legend className="sr-only">
        {part.label}: write it {part.goal} times
      </legend>
      {foldable ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`session-${part.key}`}
          className="-m-1 flex min-h-11 w-[calc(100%+0.5rem)] items-center justify-between gap-2 rounded-[12px] p-1 text-left"
        >
          <SessionHeading part={part} now={now} count={count} done={done} />
          <ChevronDown
            size={18}
            aria-hidden
            className={`shrink-0 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <SessionHeading part={part} now={now} count={count} done={done} />
        </div>
      )}
      <div id={`session-${part.key}`} hidden={!open}>
        <p className="mt-2 mb-2 text-[12px] text-ink-2">{part.when}</p>
        <ol className="flex flex-col gap-1.5">
          {values.map((value, i) => {
            const ok = value.trim() !== "" && matches(value, affirmation);
            return (
              <li key={i} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="w-5 text-right font-mono text-[12px] text-muted"
                >
                  {i + 1}
                </span>
                <label className="min-w-0 flex-1">
                  <span className="sr-only">
                    {part.label}, line {i + 1} of {part.goal}
                  </span>
                  <input
                    className="field min-h-11 bg-surface"
                    value={value}
                    disabled={disabled}
                    onChange={(e) =>
                      onChange(
                        values.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                    placeholder={
                      disabled ? "Choose today’s line first" : "Write it here"
                    }
                    maxLength={300}
                    autoComplete="off"
                    autoCapitalize="sentences"
                  />
                </label>
                <span
                  className="w-4"
                  aria-label={ok ? "Matches today’s line" : undefined}
                >
                  {ok && <Check size={15} aria-hidden className="text-green" />}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </fieldset>
  );
}

function SessionHeading({
  part,
  now,
  count,
  done,
}: {
  part: (typeof PARTS)[number];
  now: boolean;
  count: number;
  done: boolean;
}) {
  return (
    <>
      <span className="text-[15px] font-semibold text-ink">
        {part.label} · {part.goal}×
        {now && (
          <span className="chip ml-2 bg-primary text-[11px] text-on-primary">
            Now
          </span>
        )}
      </span>
      <span
        className={`ml-auto text-[12.5px] ${done ? "font-semibold text-green" : "text-ink-2"}`}
      >
        {done ? "Done ✓" : `${count} of ${part.goal}`}
      </span>
    </>
  );
}

function RecentDots({
  recent,
  today,
  todayWritten,
}: {
  recent: { date: string; written: number }[];
  today: string;
  todayWritten: number;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] text-ink-2">Last 14 days</p>
      <ol className="flex flex-wrap gap-1.5">
        {recent.map((d) => {
          const written = d.date === today ? todayWritten : d.written;
          const tone =
            written >= TOTAL
              ? "bg-primary"
              : written > 0
                ? "bg-tint-sky ring-1 ring-primary"
                : "bg-border";
          const label = `${formatDay(d.date)}: ${written >= TOTAL ? "all 18 lines" : `${written} of 18 lines`}`;
          return (
            <li
              key={d.date}
              title={label}
              className={`size-5 rounded-[6px] ${tone}`}
            >
              <span className="sr-only">{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------- manifestations ----------

function Manifestations() {
  const entries = useManifestations();
  const add = useAddManifestation();
  const [text, setText] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || add.isPending) return;
    add.mutate(body, {
      onSuccess: () => setText(""),
      onError: (error) => toast(error.message, "error"),
    });
  };
  const list = entries.data ?? [];
  const came = list.filter((m) => m.manifested_at).length;

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="mlist">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mlist" className="heading text-[25px]">
          What I’m manifesting
        </h2>
        {list.length > 0 && (
          <span className="text-[12.5px] text-muted">
            {came} of {list.length} came true
          </span>
        )}
      </div>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5">
          <span className="sr-only">Write a manifestation</span>
          <textarea
            className="field min-h-28 py-2.5 text-[15px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write anything: the life, the work, the person you’re becoming. As if it’s already here."
            maxLength={4000}
          />
        </label>
        <button
          type="submit"
          className="btn btn-primary self-end"
          disabled={!text.trim() || add.isPending}
        >
          <Sparkles size={15} aria-hidden /> {add.isPending ? "Saving…" : "Add"}
        </button>
      </form>

      {entries.isError ? (
        <p className="text-sm text-danger">
          Couldn’t load what you wrote. Try reloading.
        </p>
      ) : entries.isPending ? (
        <div
          className="h-24 animate-pulse rounded-[16px] bg-surface-2"
          aria-hidden
        />
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-2">
          Nothing yet. Start with one thing you want, written as if it’s already
          true.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {list.map((m) => (
            <EntryCard key={m.id} entry={m} />
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryCard({ entry }: { entry: Manifestation }) {
  const update = useUpdateManifestation();
  const remove = useDeleteManifestation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.body);
  const [confirming, setConfirming] = useState(false);
  const came = entry.manifested_at !== null;

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const fail = (error: Error) => toast(error.message, "error");
  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    update.mutate(
      { id: entry.id, body: draft.trim() },
      { onSuccess: () => setEditing(false), onError: fail },
    );
  };

  return (
    <li
      className={`rounded-[16px] border p-3.5 ${came ? "border-green bg-tint-sage" : "border-border bg-surface"}`}
    >
      {editing ? (
        <form onSubmit={saveEdit} className="flex flex-col gap-2">
          <label>
            <span className="sr-only">Edit manifestation</span>
            <textarea
              className="field min-h-24 py-2.5"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={4000}
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => (setEditing(false), setDraft(entry.body))}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!draft.trim() || update.isPending}
            >
              Save
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-[15px] break-words whitespace-pre-wrap text-ink">
            {entry.body}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="mr-auto text-[12px] text-muted">
              {came && entry.manifested_at
                ? `Came true ${formatDay(localDay(entry.manifested_at))}`
                : `Written ${formatDay(localDay(entry.created_at))}`}
            </span>
            <button
              type="button"
              className={`btn min-h-11 ${came ? "btn-primary" : "btn-ghost"}`}
              aria-pressed={came}
              onClick={() =>
                update.mutate(
                  { id: entry.id, manifested: !came },
                  { onError: fail },
                )
              }
            >
              <Check size={15} aria-hidden />{" "}
              {came ? "Manifested" : "It came true"}
            </button>
            <button
              type="button"
              className="btn btn-ghost min-h-11"
              onClick={() => setEditing(true)}
              aria-label="Edit"
            >
              <Pencil size={15} aria-hidden />
            </button>
            <button
              type="button"
              className={`btn btn-ghost min-h-11 ${confirming ? "text-danger" : ""}`}
              onClick={() =>
                confirming
                  ? remove.mutate(entry.id, { onError: fail })
                  : setConfirming(true)
              }
              aria-label={confirming ? "Tap again to delete" : "Delete"}
            >
              <Trash2 size={15} aria-hidden /> {confirming && "Tap again"}
            </button>
          </div>
        </>
      )}
    </li>
  );
}
