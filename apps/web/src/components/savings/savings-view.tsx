"use client";

import { PiggyBank, Plus } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { useSavings } from "@/lib/api/savings";
import { rupees } from "@/lib/money";
import { lastWeekAmount, type Preset, PRESETS } from "@/lib/savings";
import { useToday } from "@/lib/use-today";

import { ChallengeHero } from "./challenge-hero";
import { NewChallengeDialog } from "./challenge-form";
import { LadderBars } from "./ladder-bars";
import { WeekChart } from "./week-chart";

/** Savings (SPEC 3.16): a 52-week challenge, its weekly boxes and a Sunday-night nudge. */
export function SavingsView() {
  const today = useToday();
  const savings = useSavings();
  const [creating, setCreating] = useState<Preset | null | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = savings.data ?? [];
  const selected = list.find((c) => c.id === selectedId) ?? list[0] ?? null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Savings"
        subtitle="Put a little aside every week. If the week's box is still open on Sunday, you get a nudge at 8 pm."
        actions={
          list.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(null)}>
              <Plus size={16} aria-hidden /> New challenge
            </button>
          )
        }
      />

      {savings.isError ? (
        <div className="card flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="text-sm text-ink-2">Couldn’t load your savings.</p>
          <button type="button" className="btn btn-ghost" onClick={() => savings.refetch()}>
            Try again
          </button>
        </div>
      ) : savings.isPending || !today ? (
        <div className="flex flex-col gap-5" aria-busy>
          <div className="h-[184px] animate-pulse rounded-[22px] bg-navy" />
          <div className="card h-80 animate-pulse" />
        </div>
      ) : selected === null ? (
        <StartPanel onPick={setCreating} />
      ) : (
        <>
          {list.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Challenges">
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === selected.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`min-h-11 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                    c.id === selected.id ? "border-transparent bg-inverse text-on-inverse" : "border-border bg-surface text-ink-2 hover:text-ink"
                  }`}
                >
                  {c.title}
                </button>
              ))}
            </div>
          )}
          <ChallengeHero key={selected.id} challenge={selected} today={today} />
          <WeekChart challenge={selected} today={today} />
        </>
      )}

      <NewChallengeDialog
        open={creating !== undefined}
        preset={creating ?? null}
        today={today}
        onClose={() => setCreating(undefined)}
        onCreated={setSelectedId}
      />
    </div>
  );
}

/** No challenge yet: the two well-known charts, or your own numbers. */
function StartPanel({ onPick }: { onPick: (preset: Preset | null) => void }) {
  return (
    <section aria-labelledby="start-heading" className="rise flex flex-col gap-5 rounded-[22px] border border-paper-border bg-paper p-5 text-paper-ink shadow-card md:p-7">
      <div className="flex items-start gap-4">
        <span className="pop grid size-14 shrink-0 place-items-center rounded-full bg-paper-pill text-paper-accent">
          <PiggyBank size={28} strokeWidth={1.6} aria-hidden className="float" />
        </span>
        <div>
          <h2 id="start-heading" className="heading text-[30px] leading-tight">
            Small steps, a full jar
          </h2>
          <p className="mt-1 max-w-xl text-sm text-paper-muted">
            Each week asks for a little more than the last. Tick the week’s box when the money is put away. After 52 weeks the boxes
            add up to your goal.
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PRESETS.map((p) => (
          <button
            key={p.title}
            type="button"
            onClick={() => onPick(p)}
            className="card card-lift flex flex-col items-start gap-2 text-left"
          >
            <span className="text-[13.5px] font-semibold text-ink">{p.title}</span>
            <span className="heading text-[34px] leading-none text-ink">{rupees(p.goal)}</span>
            <span className="text-xs text-muted">{p.blurb}</span>
            <div className="mt-1 w-full">
              <LadderBars start={p.start} goal={p.goal} />
            </div>
            <span className="text-xs text-ink-2">
              Week 1 {rupees(p.start)} → week 52 {rupees(lastWeekAmount(p.start, p.goal))}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => onPick(null)}
          className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-paper-border p-5 text-center text-paper-muted transition-colors hover:border-paper-accent hover:text-paper-ink"
        >
          <Plus size={22} aria-hidden />
          <span className="text-[13.5px] font-semibold">Your own numbers</span>
          <span className="text-xs">Pick week 1 and the goal; the weeks in between work themselves out.</span>
        </button>
      </div>
    </section>
  );
}
