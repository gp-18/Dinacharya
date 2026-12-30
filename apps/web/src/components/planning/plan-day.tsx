"use client";

import { ArrowLeft, CalendarCheck, Check, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import { StepSlide } from "@/components/ui/step-slide";
import type { Candidate, DayPlanDraft, DayPlanResult } from "@/lib/api";
import { useDayPlan, useSaveDayPlan } from "@/lib/api/planning";
import { formatLongDay, formatMinutes, formatTime, type IsoDate } from "@/lib/format";
import { initialKept, MAX_STARS, overMessage, plannedMinutes, scaleNote, toggleStar } from "@/lib/plan-day";
import { useToday } from "@/lib/use-today";

const STEPS = ["Pick your top three", "Check the load", "Your day"] as const;
type Step = 0 | 1 | 2;

const KIND: Record<Candidate["kind"], { label: string; tone: string }> = {
  goal: { label: "Goal", tone: "bg-tint-lavender text-violet-ink" },
  own: { label: "Own", tone: "bg-tint-sky text-blue-ink" },
  inbox: { label: "Inbox", tone: "bg-tint-sand text-ink" },
};

/** Plan my day (SPEC 3.14): star the top three, check the load, fit it into free time. */
export function PlanDay() {
  const today = useToday();
  const { data, isPending, isError } = useDayPlan(today);
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4">
      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your plan. Try reloading.</p>
      ) : isPending || !today ? (
        <div className="card flex flex-col gap-2" aria-hidden>
          <div className="h-8 w-2/3 animate-pulse rounded-[12px] bg-surface-2" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-[14px] bg-surface-2" />
          ))}
        </div>
      ) : (
        <Planner key={today} draft={data} day={today} />
      )}
    </div>
  );
}

function Planner({ draft, day }: { draft: DayPlanDraft; day: IsoDate }) {
  const [step, setStep] = useState<Step>(0);
  const [starred, setStarred] = useState<ReadonlySet<string>>(() => new Set(draft.candidates.filter((c) => c.starred).map((c) => c.key)));
  const [kept, setKept] = useState<ReadonlySet<string> | null>(null);
  const [result, setResult] = useState<DayPlanResult | null>(null);
  const save = useSaveDayPlan(day);
  const keep = kept ?? initialKept(draft.candidates, starred);

  const toggleKeep = (key: string) => {
    const next = new Set(keep);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setKept(next);
  };

  const planIt = () =>
    save.mutate(
      { top_three: [...starred], keep: [...keep], place: true },
      {
        onSuccess: (r) => {
          setResult(r);
          setStep(2);
        },
        onError: (error) => toast(error.message, "error"),
      },
    );

  return (
    <>
      <nav aria-label="Plan steps" className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/today" className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover">
          <ArrowLeft size={15} aria-hidden /> Back to Today
        </Link>
        <ol className="flex flex-wrap gap-1.5">
          {STEPS.map((label, i) => (
            <li
              key={label}
              aria-current={step === i ? "step" : undefined}
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium ${step === i ? "bg-inverse text-on-inverse" : "bg-surface text-ink-2 border border-border"}`}
            >
              <span className={`grid size-4.5 place-items-center rounded-full text-[11px] ${step === i ? "bg-amber text-ink" : "bg-surface-2"}`}>{i + 1}</span>
              <span className={step === i ? "" : "max-sm:sr-only"}>{label}</span>
            </li>
          ))}
        </ol>
      </nav>

      <StepSlide step={step} className="card p-5 md:p-7" labelledBy="plan-h">
        {step === 0 ? (
          <PickStep draft={draft} day={day} starred={starred} onStar={(k) => setStarred((s) => toggleStar(s, k))} onNext={() => setStep(1)} />
        ) : step === 1 ? (
          <LoadStep draft={draft} starred={starred} keep={keep} onKeep={toggleKeep} onBack={() => setStep(0)} onPlan={planIt} saving={save.isPending} />
        ) : (
          result && <DayStep result={result} bestOn={draft.best_hours_on} />
        )}
      </StepSlide>
    </>
  );
}

function PickStep({ draft, day, starred, onStar, onNext }: { draft: DayPlanDraft; day: IsoDate; starred: ReadonlySet<string>; onStar: (key: string) => void; onNext: () => void }) {
  return (
    <>
      <p className="eyebrow text-muted">{formatLongDay(day).replace(/ \d{4}$/, "")} · 2-minute plan</p>
      <h1 id="plan-h" className="heading mt-1 text-[34px] leading-tight text-ink">
        What matters most today?
      </h1>
      <p className="mt-1 text-sm text-ink-2">Star up to three. They become your top three on Today and get the best hours.</p>
      {draft.candidates.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon={CalendarCheck} title="Nothing to plan">
            No open to-dos, nothing from your goals and an empty Inbox. Add a to-do on Today or plan the day on Plans first.
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {draft.candidates.map((c) => {
            const on = starred.has(c.key);
            const full = !on && starred.size >= MAX_STARS;
            return (
              <li key={c.key} className={`flex items-center gap-2 rounded-[14px] border px-2 py-1.5 ${on ? "border-amber bg-tint-sand" : "border-border"}`}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${on ? "Unstar" : "Star"} “${c.title}”`}
                  disabled={full}
                  onClick={() => onStar(c.key)}
                  className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? "text-amber" : "text-muted hover:text-ink"} disabled:opacity-40`}
                >
                  <Star size={19} fill={on ? "currentColor" : "none"} aria-hidden />
                </button>
                <Item c={c} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-muted">
          {starred.size} of {MAX_STARS} starred
        </span>
        <button type="button" className="btn btn-primary" onClick={onNext} disabled={draft.candidates.length === 0}>
          Next: fit it into my day
        </button>
      </div>
    </>
  );
}

/** Title, meta, chips and minutes: shared by the star and keep lists. */
function Item({ c }: { c: Candidate }) {
  return (
    <>
      <span className="min-w-0 flex-1 py-1">
        <span className="block text-[14px] font-medium break-words text-ink">{c.title}</span>
        <span className="block text-[12px] text-muted">
          {c.fixed_time ? `${formatTime(c.fixed_time)} · ` : ""}
          {c.meta}
        </span>
        {c.dont_miss_twice && <span className="chip mt-1 bg-tint-peach text-danger">Don’t miss twice</span>}
      </span>
      <span className={`chip max-sm:hidden ${KIND[c.kind].tone}`}>{KIND[c.kind].label}</span>
      <span className="w-14 shrink-0 pr-2 text-right text-[12.5px] text-muted tabular-nums">{formatMinutes(c.minutes)}</span>
    </>
  );
}

type LoadProps = {
  draft: DayPlanDraft;
  starred: ReadonlySet<string>;
  keep: ReadonlySet<string>;
  onKeep: (key: string) => void;
  onBack: () => void;
  onPlan: () => void;
  saving: boolean;
};

function LoadStep({ draft, starred, keep, onKeep, onBack, onPlan, saving }: LoadProps) {
  const planned = plannedMinutes(draft.candidates, keep, starred, draft.habits_minutes);
  const capacity = draft.capacity_minutes;
  const warning = overMessage(planned, capacity);
  const note = scaleNote(draft.candidates, keep, starred);
  const percent = capacity ? (planned / capacity) * 100 : planned ? 100 : 0;
  return (
    <>
      <h1 id="plan-h" className="heading text-[34px] leading-tight text-ink">
        Does it fit?
      </h1>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {[
          ["Free time", formatMinutes(draft.free_minutes)],
          [`Focus capacity · ${Math.round(draft.ratio * 100)}%`, formatMinutes(capacity)],
          ["Planned", formatMinutes(planned)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[16px] bg-surface-2 px-3 py-2.5">
            <dt className="text-[11.5px] text-muted">{label}</dt>
            <dd className="heading text-[24px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3">
        <ProgressBar percent={percent} fill={warning ? "bg-danger" : "bg-green"} label="Planned against capacity" />
      </div>
      {draft.habits_minutes > 0 && <p className="mt-2 text-[12px] text-muted">Includes {formatMinutes(draft.habits_minutes)} for habits still due today.</p>}
      {note && <p className="mt-1 text-[12px] text-muted">{note}</p>}
      <p role="status" className={`mt-3 rounded-[14px] px-3 py-2 text-[13px] ${warning ? "bg-tint-peach text-danger" : "bg-tint-sage text-green-ink"}`}>
        {warning ?? "It fits. Untick anything you’d rather do tomorrow."}
      </p>

      <ul className="mt-4 flex flex-col gap-1.5">
        {draft.candidates.map((c) => {
          const star = starred.has(c.key);
          const on = star || keep.has(c.key);
          return (
            <li key={c.key}>
              <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[14px] border px-3 py-1 ${on ? "border-border" : "border-dashed border-border opacity-70"}`}>
                <input type="checkbox" className="size-4.5" checked={on} disabled={star} onChange={() => onKeep(c.key)} />
                {star && <Star size={14} className="text-amber" fill="currentColor" aria-label="Top three" />}
                <Item c={c} />
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[12px] text-muted">Unticked to-dos move to tomorrow. Unticked goal work stays with its goal, and Inbox items stay in the Inbox.</p>

      <div className="mt-5 flex flex-wrap justify-between gap-3">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onPlan} disabled={saving}>
          {saving ? "Planning…" : "Plan it"}
        </button>
      </div>
    </>
  );
}

function DayStep({ result, bestOn }: { result: DayPlanResult; bestOn: boolean }) {
  const first = result.placed[0];
  return (
    <>
      <h1 id="plan-h" className="heading text-[34px] leading-tight text-ink">
        Your day
      </h1>
      <p className="mt-1 text-sm text-ink-2">
        {result.placed.length ? "Here’s where everything fits." : "Nothing needed a time block."}
        {result.moved > 0 && ` ${result.moved} moved to tomorrow.`}
      </p>
      {result.placed.length > 0 && (
        <ol className="mt-4 flex flex-col">
          {result.placed.map((b) => (
            <li key={`${b.todo_id}-${b.start_time}`} className="flex items-center gap-3 border-t border-border py-2.5 first:border-t-0">
              <span className="w-32 shrink-0 font-mono text-[12.5px] text-muted tabular-nums">
                {formatTime(b.start_time)}–{formatTime(b.end_time)}
              </span>
              <span className="min-w-0 flex-1 text-[14px] font-medium break-words text-ink">{b.title}</span>
              {b.hard && bestOn && <span className="chip bg-tint-sky text-blue-ink">Best hours</span>}
            </li>
          ))}
        </ol>
      )}
      {result.unplaced.length > 0 && (
        <p className="mt-3 rounded-[14px] bg-tint-sand px-3 py-2 text-[13px] text-ink">
          Didn’t fit in today’s free time: {result.unplaced.join(", ")}. They stay on today’s list.
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <Link href="/today" className="btn btn-ghost">
          Back to Today
        </Link>
        {first && (
          <Link href={`/focus?todo=${first.todo_id}`} className="btn btn-primary">
            <Check size={15} aria-hidden /> Start first focus block
          </Link>
        )}
      </div>
    </>
  );
}
