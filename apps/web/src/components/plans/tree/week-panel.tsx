"use client";

import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import type { Goal, MonthPlan, MonthWeek } from "@/lib/api";
import { useSaveGoal } from "@/lib/api/goals";
import { useSetWeek } from "@/lib/api/plans";
import { formatAmount, formatMonth, formatRange, type IsoDate } from "@/lib/format";
import { amountOf, isFinished, looseWeekGoals, monthGoals, weekGoals, weekName } from "@/lib/goal-tree";

import { AddLine, Amount, Because, PanelHeading } from "./parts";

export const weekInputId = (goalId: string) => `week-goal-${goalId}`;

type Props = { plan: MonthPlan; week: MonthWeek; today: IsoDate; onOpen: (goal: Goal) => void; onMonth: () => void };

/** "To get there, what will you achieve this week?", asked for each monthly goal. */
export function WeekPanel({ plan, week, today, onOpen, onMonth }: Props) {
  const goals = monthGoals(plan);
  const loose = looseWeekGoals(plan, week.start);
  const over = week.end < today;
  const name = weekName(week.start, today);
  const when = name.includes("week") ? name : `in the week of ${name}`;
  return (
    <>
      <PanelHeading path={`${formatMonth(plan.month)} › ${formatRange(week.start, week.end)}`}>
        {over ? `What you set out to do ${when}` : `To get there, what will you achieve ${when}?`}
      </PanelHeading>
      {goals.length === 0 && loose.length === 0 && <StartWithMonth onMonth={onMonth} />}
      <ul className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
        {goals.map((goal) => (
          <li key={goal.id} className="min-w-0 border-t border-border pt-3.5">
            <Because label="Your monthly goal:">{goal.title}</Because>
            {goal.progress_mode === "target" && <WeekAmount goal={goal} week={week} over={over} />}
            <WeekGoals goals={weekGoals(plan, week.start, goal.id)} onOpen={onOpen} />
            {goal.progress_mode !== "target" && !over && <AddWeekGoal goal={goal} week={week} first={weekGoals(plan, week.start, goal.id).length === 0} />}
            {goal.progress_mode !== "target" && over && weekGoals(plan, week.start, goal.id).length === 0 && <p className="mt-1.5 text-[13.5px] text-muted">No goal was set for it.</p>}
          </li>
        ))}
        {loose.length > 0 && (
          <li className="min-w-0 border-t border-border pt-3.5">
            <p className="text-[13px] text-ink-2">Not part of a monthly goal</p>
            <WeekGoals goals={loose} onOpen={onOpen} />
          </li>
        )}
      </ul>
    </>
  );
}

export function StartWithMonth({ onMonth }: { onMonth: () => void }) {
  return (
    <p className="mt-4 rounded-tile border-[1.5px] border-dashed border-border-strong px-4 py-3 text-sm text-ink-2">
      Start with the month: what do you want to achieve in it?{" "}
      <button type="button" onClick={onMonth} className="min-h-11 font-medium text-primary hover:text-primary-hover">
        Add a monthly goal
      </button>
    </p>
  );
}

function WeekAmount({ goal, week, over }: { goal: Goal; week: MonthWeek; over: boolean }) {
  const setWeek = useSetWeek();
  const amount = week.amounts.find((a) => a.goal_id === goal.id);
  const target = amount?.target ?? 0;
  const done = amount?.done ?? 0;
  const left = Math.max(0, (goal.progress.total ?? 0) - goal.progress.done);
  if (over) return <p className="mt-1.5 text-[15px] font-semibold text-ink">{target ? `${amountOf(done, target, goal.unit)} done` : "Nothing planned"}</p>;
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
        <span className="text-[15px] font-semibold text-ink">For the week{goal.unit && `, in ${goal.unit}`}</span>
        <Amount
          value={target}
          unit={goal.unit}
          label={`${goal.title}: ${goal.unit ?? "amount"} in the week`}
          onSave={(value, settled) => setWeek.mutate({ goalId: goal.id, date: week.start, value }, { onSettled: settled, onError: (e) => toast(e.message, "error") })}
        />
      </div>
      <p className="mt-0.5 text-[13px] text-ink-2">
        {done > 0 && `${formatAmount(done, goal.unit)} done · `}
        {left > 0 ? `${formatAmount(left, goal.unit)} left this month` : "The month’s number is reached"}
      </p>
    </>
  );
}

/** A week's goals, finished by ticking them. */
export function WeekGoals({ goals, onOpen }: { goals: Goal[]; onOpen?: (goal: Goal) => void }) {
  const save = useSaveGoal();
  if (!goals.length) return null;
  return (
    <ul className="mt-1">
      {goals.map((g) => {
        const done = isFinished(g);
        const steps = g.steps.length > 0 && `${g.steps.filter((s) => s.done).length} of ${g.steps.length} tasks done`;
        const number = g.progress_mode === "target" && amountOf(g.progress.done, g.progress.total ?? 0, g.unit);
        return (
          <li key={g.id} className="flex items-center gap-1">
            <span className="-ml-2.5">
              <CheckButton
                checked={done}
                cheer="Week done!"
                label={`${done ? "Not finished yet" : "Finished"}: ${g.title}`}
                onToggle={() => save.mutate({ id: g.id, body: { status: g.status === "done" ? "active" : "done" } }, { onError: (e) => toast(e.message, "error") })}
              />
            </span>
            <button type="button" onClick={() => onOpen?.(g)} disabled={!onOpen} className="min-h-11 min-w-0 flex-1 rounded-[10px] py-1.5 text-left enabled:hover:text-primary">
              <span className={`block text-[15px] leading-snug font-semibold ${done ? "text-muted line-through" : ""}`}>{g.title}</span>
              {(steps || number) && <span className="block text-[13px] text-ink-2">{number || steps}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function AddWeekGoal({ goal, week, first }: { goal: Goal; week: { start: IsoDate }; first: boolean }) {
  const save = useSaveGoal();
  return (
    <AddLine
      id={weekInputId(goal.id)}
      label={`A goal for the week, towards ${goal.title}`}
      placeholder={first ? "This week I want to…" : "Another goal this week"}
      busy={save.isPending}
      onAdd={(title, done) =>
        save.mutate(
          // Finished by ticking it: ticked tasks alone don't say the week is done.
          { body: { title, period: "week", period_start: week.start, parent_id: goal.id, progress_mode: "manual" } },
          { onSuccess: done, onError: (e) => toast(e.message, "error") },
        )
      }
    />
  );
}
