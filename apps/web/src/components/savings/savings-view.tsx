"use client";

import { Bell, CalendarDays, PiggyBank } from "lucide-react";
import { type FormEvent, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { DateField } from "@/components/ui/date-field";
import { toast } from "@/components/ui/toast";
import { useSavings, useStartChallenge } from "@/lib/api/savings";
import { formatDay, type IsoDate, weekStart } from "@/lib/format";
import { rupees } from "@/lib/money";
import { PLAN } from "@/lib/savings";
import { useToday } from "@/lib/use-today";

import { ChallengeHero } from "./challenge-hero";
import { LadderBars } from "./ladder-bars";
import { WeekChart } from "./week-chart";

/** Savings (SPEC 3.16): ₹75 in week 1 rising to ₹1,00,000 after 52 weeks, with a Saturday-night nudge. */
export function SavingsView() {
  const today = useToday();
  const savings = useSavings();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Savings" subtitle="A lakh in a year, one week at a time. If the week’s box is still open on Saturday, you get a nudge at 8 pm." />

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
      ) : savings.data ? (
        <>
          <ChallengeHero challenge={savings.data} today={today} />
          <WeekChart challenge={savings.data} today={today} />
        </>
      ) : (
        <StartCard today={today} />
      )}
    </div>
  );
}

/** Before it starts: what the year looks like, and the week to begin. */
function StartCard({ today }: { today: IsoDate }) {
  const start = useStartChallenge();
  const [from, setFrom] = useState(today);
  const sunday = weekStart(from || today);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    start.mutate(from || today, {
      onSuccess: () => toast(`Started · put ${rupees(PLAN.start)} aside by Saturday`),
      onError: (error) => toast(error.message, "error"),
    });
  };

  return (
    <section aria-labelledby="start-heading" className="rise grid gap-6 rounded-[22px] border border-paper-border bg-paper p-5 text-paper-ink shadow-card md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:p-7">
      <div className="flex flex-col gap-4">
        <span className="pop grid size-14 place-items-center rounded-full bg-paper-pill text-paper-accent">
          <PiggyBank size={28} strokeWidth={1.6} aria-hidden className="float" />
        </span>
        <div>
          <h2 id="start-heading" className="heading text-[34px] leading-tight">
            {PLAN.title}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-paper-muted">
            {rupees(PLAN.start)} in week 1, a little more every week, about {rupees(PLAN.last)} in week 52. Tick the week’s box when the money
            is put away. After 52 weeks the boxes add up to {rupees(PLAN.goal)}.
          </p>
        </div>
        <ul className="flex flex-col gap-1.5 text-[13px] text-paper-muted">
          <li className="flex items-center gap-2">
            <CalendarDays size={15} aria-hidden /> Weeks run Sunday to Saturday; each box shows the Saturday it’s due
          </li>
          <li className="flex items-center gap-2">
            <Bell size={15} aria-hidden /> Saturday 8 pm reminder by push and Telegram if the week is still open
          </li>
        </ul>
      </div>
      <form onSubmit={submit} className="card flex flex-col gap-4">
        <div>
          <p className="heading text-[40px] leading-none text-ink">{rupees(PLAN.goal)}</p>
          <p className="mt-1 text-xs text-muted">in 52 weeks</p>
        </div>
        <LadderBars first={PLAN.start} last={PLAN.last} />
        <p className="flex justify-between text-xs text-ink-2">
          <span>Week 1 · {rupees(PLAN.start)}</span>
          <span>Week 52 · {rupees(PLAN.last)}</span>
        </p>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Start in the week of</span>
          <DateField value={from} onChange={setFrom} required />
          <span className="text-xs text-muted">Week 1 runs {formatDay(sunday)} to Saturday</span>
        </label>
        <button type="submit" className="btn btn-primary" disabled={start.isPending}>
          {start.isPending ? "Starting…" : "Start the challenge"}
        </button>
      </form>
    </section>
  );
}
