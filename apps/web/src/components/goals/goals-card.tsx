"use client";

import Link from "next/link";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { Goal } from "@/lib/api";
import { useGoals } from "@/lib/api/goals";
import { daysBetween, type IsoDate, levelLabel, periodLabel } from "@/lib/format";
import { progressText } from "@/lib/goals";
import { useToday } from "@/lib/use-today";

import { LEVEL_STYLE } from "./level";

/** Today's "Goals, month to today" card: this month's, this week's and today's goals. */
export function GoalsCard() {
  const today = useToday();
  const { data: goals, isPending, isError } = useGoals(today);
  const active = (goals ?? []).filter((g) => g.status !== "dropped");

  return (
    <section className="card card-lift" aria-labelledby="goals-heading">
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 id="goals-heading" className="heading text-[25px]">
          Goals, month to today
        </h2>
        <Link href="/plans" className="text-[13px] font-medium text-primary hover:text-primary-hover">
          All goals
        </Link>
      </div>
      {isError ? (
        <p className="text-sm text-danger">Couldn’t load your goals. Try reloading.</p>
      ) : isPending || !today ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[118px] animate-pulse rounded-[16px] bg-surface-2" />
          ))}
        </div>
      ) : active.length === 0 ? (
        <p className="text-sm text-ink-2">
          No goals for this month yet.{" "}
          <Link href="/plans?new=1" className="font-medium text-primary hover:text-primary-hover">
            Set your first goal
          </Link>
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
          {active.map((goal) => (
            <GoalTile key={goal.id} goal={goal} parent={active.find((g) => g.id === goal.parent_id)} today={today} />
          ))}
        </ul>
      )}
    </section>
  );
}

function GoalTile({ goal, parent, today }: { goal: Goal; parent?: Goal; today: IsoDate }) {
  const style = LEVEL_STYLE[goal.period];
  const left = daysBetween(today, goal.period_end);
  const extra =
    goal.period === "month"
      ? `${left} ${left === 1 ? "day" : "days"} left`
      : parent && `feeds ${levelLabel(parent.period, parent.period_start, today).toLowerCase()}`;
  return (
    <li className="rounded-[16px] bg-surface-2 p-3.5">
      <span className={`chip ${style.chip}`}>{periodLabel(goal.period, goal.period_start, today)}</span>
      <p className="mt-2.5 mb-3 text-[15px] leading-snug font-semibold">{goal.title}</p>
      <ProgressBar percent={goal.progress.percent} fill={style.fill} label={`${goal.title} progress`} />
      <p className="mt-1.5 text-xs text-muted">{[progressText(goal), extra].filter(Boolean).join(" · ")}</p>
    </li>
  );
}
