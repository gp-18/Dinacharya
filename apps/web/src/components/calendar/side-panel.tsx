"use client";

import Link from "next/link";

import { GoalsSummary } from "@/components/goals/goals-summary";
import { useMonthPlan } from "@/lib/api/plans";
import { formatMonth, type IsoDate } from "@/lib/format";

/** This month's goals and what this week does for each, beside the calendar (SPEC 3.3). */
export function GoalsPanel({ today }: { today: IsoDate }) {
  const { data: plan } = useMonthPlan(today);
  return (
    <aside aria-label="Goals">
      <section className="card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="heading text-[22px]">{plan ? `${formatMonth(plan.month).split(" ")[0]} goals` : "Goals"}</h2>
          <Link href="/plans" className="text-[13px] font-medium text-primary hover:text-primary-hover">
            Open Plans
          </Link>
        </div>
        {plan ? <GoalsSummary plan={plan} today={today} /> : <div className="h-48 animate-pulse rounded-tile bg-surface-2" aria-hidden />}
      </section>
    </aside>
  );
}
