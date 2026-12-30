"use client";

import { ArrowLeft, Minus, Plus, Target } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { CarryOver, WeekHabits } from "@/components/planning/week-review";
import { Because } from "@/components/plans/tree/parts";
import { AddWeekGoal, WeekGoals } from "@/components/plans/tree/week-panel";
import { Confetti } from "@/components/ui/confetti";
import { toast } from "@/components/ui/toast";
import { StepSlide } from "@/components/ui/step-slide";
import type { WeekPlanDraft } from "@/lib/api";
import { useSaveWeekPlan, useWeekPlan } from "@/lib/api/planning";
import { useMonthPlan } from "@/lib/api/plans";
import { formatAmount, formatDay, formatRange } from "@/lib/format";
import { monthGoals, planMonth, weekGoals, weekName } from "@/lib/goal-tree";
import { useToday } from "@/lib/use-today";
import { focusLine, moodVersus, nudge, toggleDay, versusBefore, weekDays } from "@/lib/week-plan";

const STEPS = ["Review", "Goals", "Days", "Done"] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Weekly planning (SPEC 3.14): review, this week's goals, days, lock in. */
export function WeekPlanView() {
  const raw = useSearchParams().get("start");
  const start = raw && ISO_DATE.test(raw) ? raw : null;
  const { data, isPending, isError } = useWeekPlan(start);

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
      {isError ? (
        <>
          <BackLink />
          <p className="card text-sm text-danger">Couldn’t load the week. Try reloading.</p>
        </>
      ) : isPending ? (
        <>
          <BackLink />
          <div className="card h-96 animate-pulse" aria-hidden />
        </>
      ) : (
        <Planner key={data.week_start} draft={data} start={start} />
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/plans" className="inline-flex min-h-11 items-center gap-1.5 self-start text-[13px] font-medium text-primary hover:text-primary-hover">
      <ArrowLeft size={15} aria-hidden /> Back to Plans
    </Link>
  );
}

/** Holds the choices for one week; keyed by the week so a new week starts fresh. */
function Planner({ draft, start }: { draft: WeekPlanDraft; start: string | null }) {
  const [step, setStep] = useState(0);
  const [lesson, setLesson] = useState(draft.lesson);
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(draft.targets.map((t) => [t.goal_id, Number(t.current ?? t.suggested)])),
  );
  const [daysOff, setDaysOff] = useState<number[]>(draft.days_off);
  const [burst, setBurst] = useState(0);
  const save = useSaveWeekPlan(start);

  const lockIn = () =>
    save.mutate(
      { lesson: lesson.trim(), days_off: daysOff, targets: draft.targets.map((t) => ({ goal_id: t.goal_id, value: values[t.goal_id] ?? 0 })) },
      { onSuccess: () => setBurst((b) => b + 1), onError: (error) => toast(error.message, "error") },
    );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        <Stepper step={step} onPick={setStep} />
      </div>

      <StepSlide step={step} className="card relative overflow-hidden" labelledBy="week-step-h">
        <Confetti burst={step === 3 ? burst : 0} />
        <p className="eyebrow text-muted">
          Weekly plan · about 20 minutes · {formatRange(draft.week_start, draft.week_end)}
        </p>
        {step === 0 && <Review draft={draft} start={start} daysOff={daysOff} lesson={lesson} onLesson={setLesson} />}
        {step === 1 && (
          <Targets
            draft={draft}
            values={values}
            onChange={(id, value) => setValues((v) => ({ ...v, [id]: value }))}
          />
        )}
        {step === 2 && <Days start={draft.week_start} daysOff={daysOff} onToggle={(d) => setDaysOff((off) => toggleDay(off, d))} />}
        {step === 3 && <Done draft={draft} daysOff={daysOff} locked={burst > 0} saving={save.isPending} onLock={lockIn} />}

        {step < 3 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            {step > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
                Back
              </button>
            ) : (
              <span />
            )}
            <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
              {["Next: this week’s goals", "Next: split into days", "Next: lock it in"][step]}
            </button>
          </div>
        )}
      </StepSlide>
    </>
  );
}

function Stepper({ step, onPick }: { step: number; onPick: (step: number) => void }) {
  return (
    <ol className="flex flex-wrap gap-1.5" aria-label="Steps">
      {STEPS.map((label, i) => (
        <li key={label}>
          <button
            type="button"
            onClick={() => onPick(i)}
            aria-current={i === step ? "step" : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-full px-3 text-[12.5px] font-semibold ${
              i === step ? "bg-inverse text-on-inverse" : "border border-border bg-surface text-ink-2 hover:text-ink"
            }`}
          >
            <span
              className={`grid size-5 place-items-center rounded-full text-[11px] ${i === step ? "bg-amber text-navy" : "bg-surface-2 text-ink-2"}`}
              aria-hidden
            >
              {i + 1}
            </span>
            <span className={i === step ? "" : "max-sm:sr-only"}>{label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h1 id="week-step-h" className="heading mt-1 text-[32px] leading-tight text-ink md:text-[38px]">
      {children}
    </h1>
  );
}

type ReviewProps = { draft: WeekPlanDraft; start: string | null; daysOff: number[]; lesson: string; onLesson: (lesson: string) => void };

function Review({ draft, start, daysOff, lesson, onLesson }: ReviewProps) {
  const r = draft.review;
  const focusChange = versusBefore(r.focus_done_minutes, r.focus_before_minutes);
  const moodChange = moodVersus(r.mood, r.mood_before);
  const focus = focusLine(r.focus_done_minutes, r.focus_planned_minutes);
  const today = useToday();
  const name = today ? weekName(r.start, today) : "the week";
  return (
    <>
      <Heading>How did {name} go?</Heading>
      <p className="mt-1 text-[13px] text-muted">{formatRange(r.start, r.end)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat tone="bg-navy text-on-navy ring-1 ring-navy-border ring-inset" valueTone="text-amber" value={r.achievement == null ? "–" : `${r.achievement}%`} note={r.todos_total ? `of the plan · ${r.todos_done} of ${r.todos_total} to-dos` : "of what you planned"} />
        <Stat tone="bg-tint-lavender text-ink" value={focus.value} note={focusChange ? `${focus.note} · ${focusChange}` : focus.note} />
        <Stat tone="bg-tint-sage text-ink" value={r.mood_word ?? "–"} note={r.mood == null ? "average mood" : `average mood (${r.mood.toFixed(1)})${moodChange ? ` · ${moodChange}` : ""}`} />
        <Stat tone="bg-tint-sand text-ink" value={r.accuracy == null ? "–" : `${r.accuracy}%`} note="estimate accuracy" />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Bullets title="Wins (from your journal)" tone="text-green-ink" items={r.wins} empty="No wins written in the journal this week." />
        <Bullets title="Misses" tone="text-danger" items={r.misses} empty="Nothing behind. Nice." />
      </div>
      <WeekHabits habits={r.habits} />
      <CarryOver todos={r.open_todos} start={start} daysOff={daysOff} />
      <label className="mt-4 block">
        <span className="text-[13px] font-semibold text-ink">One lesson to carry into next week</span>
        <textarea
          className="field mt-2 min-h-20 w-full resize-y"
          value={lesson}
          maxLength={2000}
          onChange={(e) => onLesson(e.target.value)}
          placeholder={r.last_lesson || "e.g. Do DSA first thing, before the phone."}
        />
      </label>
    </>
  );
}

function Stat({ tone, valueTone = "", value, note }: { tone: string; valueTone?: string; value: string; note: string }) {
  return (
    <div className={`rounded-[16px] px-3.5 py-3 ${tone}`}>
      <p className={`heading text-[28px] leading-tight ${valueTone}`}>{value}</p>
      <p className="mt-1 text-[11.5px] opacity-80">{note}</p>
    </div>
  );
}

function Bullets({ title, tone, items, empty }: { title: string; tone: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-[16px] bg-surface-2 px-4 py-3">
      <h2 className={`text-[13px] font-semibold ${tone}`}>{title}</h2>
      {items.length ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-muted">{empty}</p>
      )}
    </div>
  );
}

type TargetsProps = { draft: WeekPlanDraft; values: Record<string, number>; onChange: (goalId: string, value: number) => void };

/** What each monthly goal gets this week: an amount for a number, words for the others. */
function Targets({ draft, values, onChange }: TargetsProps) {
  const { data: plan } = useMonthPlan(useToday(), planMonth(draft.week_start));
  const goals = plan ? monthGoals(plan).filter((g) => g.status === "active") : [];
  const words = goals.filter((g) => g.progress_mode !== "target");
  return (
    <>
      <Heading>To get there, what will you achieve this week?</Heading>
      {!plan ? (
        <div className="mt-4 h-40 animate-pulse rounded-tile bg-surface-2" aria-hidden />
      ) : !goals.length && !draft.targets.length ? (
        <div className="mt-4">
          <EmptyState icon={Target} title="No monthly goals yet" action={<Link href="/plans?open=month" className="btn btn-primary">Add a monthly goal</Link>}>
            Start with what you want to achieve this month. Then this step asks what the week does for it.
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-4">
            {draft.targets.map((t) => {
              const value = values[t.goal_id] ?? 0;
              return (
                <li key={t.goal_id} className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
                  <div className="min-w-0 flex-1 basis-52">
                    <Because label="Your monthly goal:">{t.title}</Because>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatAmount(Number(t.remaining), t.unit)} left · {t.weeks_left} {t.weeks_left === 1 ? "week" : "weeks"} left · suggested{" "}
                      {formatAmount(Number(t.suggested), t.unit)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1" role="group" aria-label={`${t.title} this week`}>
                    <StepButton label={`Less for ${t.title}`} onClick={() => onChange(t.goal_id, nudge(value, -1))} disabled={value <= 0}>
                      <Minus size={16} aria-hidden />
                    </StepButton>
                    <output className="min-w-16 text-center font-mono text-[15px] font-medium text-ink tabular-nums" aria-live="polite">
                      {formatAmount(value, t.unit)}
                    </output>
                    <StepButton label={`More for ${t.title}`} onClick={() => onChange(t.goal_id, nudge(value, 1))}>
                      <Plus size={16} aria-hidden />
                    </StepButton>
                  </div>
                </li>
              );
            })}
            {words.map((goal) => {
              const mine = weekGoals(plan, draft.week_start, goal.id);
              return (
                <li key={goal.id} className="border-t border-border py-3 first:border-t-0">
                  <Because label="Your monthly goal:">{goal.title}</Because>
                  <WeekGoals goals={mine} />
                  <AddWeekGoal goal={goal} week={{ start: draft.week_start }} first={mine.length === 0} />
                </li>
              );
            })}
        </ul>
      )}
    </>
  );
}

function StepButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 enabled:hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function Days({ start, daysOff, onToggle }: { start: string; daysOff: number[]; onToggle: (weekday: number) => void }) {
  return (
    <>
      <Heading>Which days are on?</Heading>
      <p className="mt-1 text-[13px] text-ink-2">Switch off days for trips or rest. Targets are spread over the days that are on.</p>
      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-7">
        {weekDays(start).map((d) => {
          const on = !daysOff.includes(d.weekday);
          return (
            <button
              key={d.iso}
              type="button"
              aria-pressed={on}
              aria-label={`${formatDay(d.iso)}: ${on ? "on" : "off"}`}
              onClick={() => onToggle(d.weekday)}
              className={`flex min-h-16 flex-col items-center justify-center rounded-[14px] border text-[13px] font-medium ${
                on ? "border-primary bg-primary text-on-primary" : "border-border bg-surface-2 text-muted line-through"
              }`}
            >
              <span>{d.label}</span>
              <span className="text-[17px]">{d.day}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        {7 - daysOff.length} {7 - daysOff.length === 1 ? "day" : "days"} on
        {daysOff.length === 7 && " · with every day off, nothing gets a share"}
      </p>
    </>
  );
}

function Done({ draft, daysOff, locked, saving, onLock }: { draft: WeekPlanDraft; daysOff: number[]; locked: boolean; saving: boolean; onLock: () => void }) {
  return locked ? (
    <>
      <Heading>Week locked in</Heading>
      <p className="mt-1 text-[13px] text-ink-2">Your numbers are spread over the days that are on. Open a day on Plans to pick what you’ll do.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/plans" className="btn btn-primary">
          See Plans
        </Link>
        <Link href="/today" className="btn btn-ghost">
          Go to Today
        </Link>
      </div>
    </>
  ) : (
    <>
      <Heading>Lock in the week</Heading>
      <p className="mt-1 text-[13px] text-ink-2">
        Your goals for {formatRange(draft.week_start, draft.week_end)}, spread over {7 - daysOff.length} {daysOff.length === 6 ? "day" : "days"}.
      </p>
      {draft.locked_at && (
        <p className="mt-2 text-[13px] text-muted">
          Locked in on {new Date(draft.locked_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}; saving again updates it.
        </p>
      )}
      <button type="button" className="btn btn-primary mt-5" onClick={onLock} disabled={saving}>
        {saving ? "Locking in…" : "Lock in the week"}
      </button>
    </>
  );
}
