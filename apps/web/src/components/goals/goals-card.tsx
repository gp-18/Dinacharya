"use client";

import Link from "next/link";

import { useMonthPlan } from "@/lib/api/plans";
import { formatMonth } from "@/lib/format";
import { useToday } from "@/lib/use-today";

import { GoalsSummary } from "./goals-summary";

/** Today's goals card: this month's goals and what this week does for each. */
export function GoalsCard() {
  const today = useToday();
  const { data: plan, isError } = useMonthPlan(today);
  return (
    <section className="card card-lift" aria-labelledby="goals-heading">
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 id="goals-heading" className="heading text-[25px]">
          {plan ? `${formatMonth(plan.month).split(" ")[0]} goals` : "Your goals"}
        </h2>
        <Link href="/plans" className="text-[13px] font-medium text-primary hover:text-primary-hover">
          Open Plans
        </Link>
      </div>
      {isError ? (
        <p className="text-sm text-danger">Couldn’t load your goals. Try reloading.</p>
      ) : !plan || !today ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[132px] animate-pulse rounded-tile bg-surface-2" />
          ))}
        </div>
      ) : (
        <GoalsSummary plan={plan} today={today} className="grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))]" />
      )}
    </section>
  );
}
