"use client";

import Link from "next/link";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { Goal } from "@/lib/api";
import { useGoals } from "@/lib/api/goals";
import { addDays, formatDay, formatMonth, formatRange, type IsoDate, isoWeek, monthEnd, monthStart, weekStart } from "@/lib/format";
import { progressText } from "@/lib/goals";

/** This month's, this week's and today's goals beside the calendar (SPEC 3.3). */
export function GoalsPanel({ today }: { today: IsoDate }) {
  const { data: goals } = useGoals(monthStart(today), monthEnd(today));
  const list = (goals ?? []).filter((g) => g.status !== "dropped");
  const week = weekStart(today);
  const groups: { title: string; chip: string; chipClass: string; goals: Goal[] }[] = [
    {
      title: `${formatMonth(today).split(" ")[0]} goals`,
      chip: "Monthly",
      chipClass: "bg-tint-lavender text-violet-ink",
      goals: list.filter((g) => g.period === "month"),
    },
    {
      title: "This week",
      chip: `Week ${isoWeek(today)} · ${formatRange(week, addDays(week, 6))}`,
      chipClass: "bg-tint-sky text-blue-ink",
      goals: list.filter((g) => g.period === "week" && g.period_start === week),
    },
    {
      title: `Today, ${formatDay(today)}`,
      chip: "Daily",
      chipClass: "bg-tint-sage text-green-ink",
      goals: list.filter((g) => g.period === "day" && g.period_start === today),
    },
  ];

  return (
    <aside className="flex flex-col gap-[18px]" aria-label="Goals">
      {groups.map((group) => (
        <section key={group.title} className="card">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="heading text-[22px]">{group.title}</h2>
            <span className={`chip ${group.chipClass}`}>{group.chip}</span>
          </div>
          {group.goals.length ? (
            <ul className="flex flex-col gap-3">
              {group.goals.map((g) => (
                <li key={g.id}>
                  <div className="mb-1 flex justify-between gap-2 text-[13px]">
                    <span className="truncate font-medium">{g.title}</span>
                    <span className="shrink-0 text-muted tabular-nums">{progressText(g)}</span>
                  </div>
                  <ProgressBar percent={g.progress.percent} fill="bg-violet" label={`${g.title} progress`} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">Nothing set.</p>
          )}
        </section>
      ))}
      <Link href="/plans?new=1" className="btn btn-ghost">
        Add a goal
      </Link>
    </aside>
  );
}
