"use client";

import Link from "next/link";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { Goal, MonthPlan } from "@/lib/api";
import type { IsoDate } from "@/lib/format";
import { amountOf, isFinished, monthGoals, monthProgress, openWeek, weekGoals } from "@/lib/goal-tree";

/** Each monthly goal, how far it is, and what this week does for it. For Today and the Calendar. */
export function GoalsSummary({ plan, today, className = "" }: { plan: MonthPlan; today: IsoDate; className?: string }) {
  const goals = monthGoals(plan);
  if (!goals.length) {
    return (
      <p className="text-sm text-ink-2">
        What do you want to achieve this month?{" "}
        <Link href="/plans?open=month" className="font-medium text-primary hover:text-primary-hover">
          Set your first goal
        </Link>
      </p>
    );
  }
  return (
    <ul className={`grid gap-3 ${className}`}>
      {goals.map((goal) => (
        <li key={goal.id} className="flex flex-col rounded-tile bg-surface-2 p-3.5">
          <p className="mb-3 text-[15px] leading-snug font-semibold">{goal.title}</p>
          <div className="mt-auto">
            <ProgressBar percent={goal.progress.percent} fill={isFinished(goal) ? "bg-green" : "bg-violet"} label={`${goal.title} progress`} />
          </div>
          <p className="mt-1.5 text-xs text-muted tabular-nums">{monthProgress(goal)}</p>
          <ThisWeek plan={plan} goal={goal} today={today} />
        </li>
      ))}
    </ul>
  );
}

function ThisWeek({ plan, goal, today }: { plan: MonthPlan; goal: Goal; today: IsoDate }) {
  const week = openWeek(plan, { at: "day", date: today });
  if (!week || goal.status === "done") return null;
  const amount = week.amounts.find((a) => a.goal_id === goal.id);
  const goals = weekGoals(plan, week.start, goal.id);
  const parts = [...(amount && amount.target > 0 ? [amountOf(amount.done, amount.target, goal.unit)] : []), ...goals.map((g) => (isFinished(g) ? `${g.title} ✓` : g.title))];
  return (
    <p className="mt-2 border-t border-border pt-2 text-[13px] leading-snug text-ink-2">
      {parts.length ? (
        <>
          This week: <span className="font-medium text-ink">{parts.join(", ")}</span>
        </>
      ) : (
        <Link href="/plans?open=week" className="inline-flex min-h-6 items-center font-medium text-primary hover:text-primary-hover">
          What will you do for it this week?
        </Link>
      )}
    </p>
  );
}
