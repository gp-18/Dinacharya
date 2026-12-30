"use client";

import { ArrowRight, CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PickButton, usePick } from "@/components/todos/use-pick";
import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import type { Goal, MonthPlan, MonthWeek, Todo, TodoDay } from "@/lib/api";
import { useAddStep } from "@/lib/api/goals";
import { useSetTarget } from "@/lib/api/plans";
import { useTodos, useUpdateTodo } from "@/lib/api/todos";
import { formatAmount, formatDay, formatMonth, formatRange, formatSlash, formatTime, formatWeekday, type IsoDate } from "@/lib/format";
import { isFinished, looseWeekGoals, monthGoals, otherSteps, type Row, rowsByGoal, weekGoals } from "@/lib/goal-tree";

import { AddLine, Amount, Because, PanelHeading } from "./parts";
import { StartWithMonth } from "./week-panel";

type Props = {
  plan: MonthPlan;
  week: MonthWeek;
  day: IsoDate;
  today: IsoDate;
  onOpen: (goal: Goal) => void;
  /** Go to the week, to choose a goal for `goalId`. */
  onWeek: (goalId: string) => void;
  onMonth: () => void;
};

/** "What do you want to do today?": each goal's work for the day, picked into the to-dos or not. */
export function DayPanel({ plan, week, day, today, onOpen, onWeek, onMonth }: Props) {
  const { data, isError } = useTodos(day);
  const past = day < today;
  const when = day === today ? "today" : `on ${formatWeekday(day)}, ${formatSlash(day)}`;
  return (
    <>
      <PanelHeading path={`${formatMonth(plan.month)} › ${formatRange(week.start, week.end)} › ${day === today ? `Today, ${formatSlash(day)}` : formatWeekday(day)}`}>
        {past ? `What you did ${when}` : `What do you want to do ${when}?`}
      </PanelHeading>
      {isError ? (
        <p className="mt-4 text-sm text-danger">Couldn’t load that day. Try reloading.</p>
      ) : !data ? (
        <div className="mt-4 h-48 animate-pulse rounded-tile bg-surface-2" aria-hidden />
      ) : past ? (
        <div className="mt-3 max-w-[640px]">
          <DayTodos data={data} day={day} today={today} />
        </div>
      ) : (
        <div className="mt-4 grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <DayWork plan={plan} week={week} day={day} data={data} onOpen={onOpen} onWeek={onWeek} onMonth={onMonth} />
          <section aria-labelledby="day-todos-heading" className="rounded-tile bg-surface-2 p-4">
            <h3 id="day-todos-heading" className="heading text-[22px] text-ink">
              {day === today ? "Today’s to-dos" : "To-dos that day"}
            </h3>
            <DayTodos data={data} day={day} today={today} />
          </section>
        </div>
      )}
    </>
  );
}

type WorkProps = Pick<Props, "plan" | "week" | "day" | "onOpen" | "onWeek" | "onMonth"> & { data: TodoDay };

function DayWork({ plan, week, day, data, onOpen, onWeek, onMonth }: WorkProps) {
  const rows = rowsByGoal(data, plan.goals);
  const goals = monthGoals(plan);
  const loose = looseWeekGoals(plan, week.start);
  const daily = plan.goals.filter((g) => g.period === "day" && g.period_start === day && g.status !== "dropped");
  const amounts = new Map(week.amounts.map((a) => [a.goal_id, a]));
  if (!goals.length && !loose.length && !daily.length) return <StartWithMonth onMonth={onMonth} />;
  return (
    <ul className="flex min-w-0 flex-col gap-5">
      {goals.map((goal) => {
        const weeks = weekGoals(plan, week.start, goal.id);
        const own = rows.get(goal.id) ?? [];
        const number = goal.progress_mode === "target";
        return (
          <li key={goal.id} className="flex min-w-0 flex-col gap-4 border-t border-border pt-3.5">
            {number && (
              <div>
                <Because label="Your weekly goal:">{formatAmount(amounts.get(goal.id)?.target ?? 0, goal.unit)}</Because>
                <DayAmount goal={goal} rows={own} day={day} />
              </div>
            )}
            {weeks.map((w) => (
              <WeekGoalWork key={w.id} goal={w} week={week} day={day} rows={rows.get(w.id) ?? []} onOpen={onOpen} />
            ))}
            {!number && (own.length > 0 || weeks.length === 0) && (
              <div>
                <Because label="Your monthly goal:">{goal.title}</Because>
                <Rows rows={own} day={day} />
                {weeks.length === 0 && (
                  <>
                    <Others goal={goal} week={week} day={day} />
                    <p className="text-[13.5px] text-ink-2">
                      No goal for this week yet.{" "}
                      <button type="button" onClick={() => onWeek(goal.id)} className="min-h-11 font-medium text-primary hover:text-primary-hover">
                        Choose this week’s goal
                      </button>
                    </p>
                  </>
                )}
              </div>
            )}
          </li>
        );
      })}
      {[...loose, ...daily].map((goal) => (
        <li key={goal.id} className="min-w-0 border-t border-border pt-3.5">
          {goal.period === "week" ? (
            <WeekGoalWork goal={goal} week={week} day={day} rows={rows.get(goal.id) ?? []} onOpen={onOpen} />
          ) : (
            <>
              <Because label="A goal for the day:">{goal.title}</Because>
              <Rows rows={rows.get(goal.id) ?? []} day={day} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A number goal's share of the day. */
function DayAmount({ goal, rows, day }: { goal: Goal; rows: Row[]; day: IsoDate }) {
  const setTarget = useSetTarget();
  const missed = rows.filter((r) => r.missed);
  const share = rows.find((r) => !r.missed && (r.work?.kind === "target" || r.todo?.share));
  const rest = rows.filter((r) => r !== share && !r.missed);
  const value = Number(share?.work?.share?.value ?? share?.todo?.share?.value ?? 0);
  return (
    <>
      {missed.length > 0 && <Rows rows={missed} day={day} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-40 py-1.5 text-[15px] leading-snug font-semibold text-ink">
          {goal.title}
          <span className="block text-[13px] font-normal text-ink-2">For the day{goal.unit && `, in ${goal.unit}`}</span>
        </span>
        <span className="flex items-center gap-x-3 gap-y-1 max-sm:w-full max-sm:flex-wrap max-sm:justify-between">
          <Amount
            value={value}
            unit={goal.unit}
            label={`${goal.title}: ${goal.unit ?? "amount"} for the day`}
            disabled={share?.todo?.done}
            onSave={(next, settled) =>
              setTarget.mutate({ goalId: goal.id, level: "day", date: day, value: next }, { onSettled: settled, onError: (e) => toast(e.message, "error") })
            }
          />
          {share ? <Pick row={share} day={day} /> : <span className="w-[104px] text-right text-[13px] text-muted">Nothing planned</span>}
        </span>
      </div>
      {rest.length > 0 && <Rows rows={rest} day={day} />}
    </>
  );
}

type WeekWorkProps = { goal: Goal; week: MonthWeek; day: IsoDate; rows: Row[]; onOpen: (goal: Goal) => void };

/** A weekly goal's tasks for the day, a line to add one, and what else could be done that day. */
function WeekGoalWork({ goal, week, day, rows, onOpen }: WeekWorkProps) {
  const add = useAddStep();
  const done = isFinished(goal);
  return (
    <div>
      <p className="text-[13px] leading-snug text-ink-2">
        Your weekly goal:{" "}
        <button type="button" onClick={() => onOpen(goal)} className={`text-left font-semibold hover:text-primary ${done ? "text-muted line-through" : "text-ink"}`}>
          {goal.title}
        </button>
      </p>
      <Rows rows={rows} day={day} />
      {done ? (
        <p className="mt-1 text-[13px] text-green-ink">Finished. Nothing more to do for it.</p>
      ) : (
        <>
          <AddLine
            label={`A task for ${formatDay(day)}, towards ${goal.title}`}
            placeholder={rows.length ? "Another task" : "What will you do for it?"}
            busy={add.isPending}
            onAdd={(title, ok) => add.mutate({ goalId: goal.id, title, plannedDate: day }, { onSuccess: ok, onError: (e) => toast(e.message, "error") })}
          />
          <Others goal={goal} week={week} day={day} />
        </>
      )}
    </div>
  );
}

const FEW = 3;

/** Tasks planned for another day of the week, or for none, that could be done on this one. */
function Others({ goal, week, day }: { goal: Goal; week: MonthWeek; day: IsoDate }) {
  const [all, setAll] = useState(false);
  const pick = usePick(day);
  const steps = otherSteps(goal, day, week);
  if (!steps.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[13px] font-medium text-muted">Also this week</p>
      <ul>
        {steps.slice(0, all ? undefined : FEW).map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-1">
            <span className="min-w-0 flex-1 text-[14.5px] leading-snug text-ink">
              {s.title}
              <span className="block text-[13px] text-muted">{s.date ? formatDay(s.date) : "No day yet"}</span>
            </span>
            <button type="button" className="btn btn-ghost min-h-11 shrink-0 px-3.5 text-[13px]" disabled={pick.busy} onClick={() => pick.add({ kind: "step", id: s.id, title: s.title, share: null }, day)}>
              Do it {formatWeekday(day, "short")}
            </button>
          </li>
        ))}
      </ul>
      {!all && steps.length > FEW && (
        <button type="button" onClick={() => setAll(true)} className="min-h-11 text-[13px] font-medium text-primary hover:text-primary-hover">
          Show {steps.length - FEW} more
        </button>
      )}
    </div>
  );
}

function Rows({ rows, day }: { rows: Row[]; day: IsoDate }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-0.5">
      {rows.map((row) => (
        <li key={row.key} className="flex items-center gap-3 py-1">
          <span className="min-w-0 flex-1 text-[15px] leading-snug text-ink">
            {row.missed && <span className="chip mb-0.5 bg-tint-peach font-semibold text-danger">Don’t miss twice</span>}
            <span className="block">{row.title}</span>
          </span>
          <Pick row={row} day={day} />
        </li>
      ))}
    </ul>
  );
}

function Pick({ row, day }: { row: Row; day: IsoDate }) {
  const pick = usePick(day);
  return (
    <PickButton
      title={row.title}
      state={row.todo?.done ? "done" : row.todo ? "in" : "out"}
      busy={pick.busy}
      onClick={() => (row.todo ? pick.remove(row.todo) : row.work && pick.add(row.work))}
    />
  );
}

/** The day's to-do list: what was picked from goals, and your own. */
function DayTodos({ data, day, today }: { data: TodoDay; day: IsoDate; today: IsoDate }) {
  const update = useUpdateTodo();
  const toggle = (todo: Todo) => update.mutate({ todo, body: { done: !todo.done } }, { onError: (e) => toast(e.message, "error") });
  return (
    <>
      {data.items.length ? (
        <ul className="mt-1.5">
          {data.items.map((t) => (
            <li key={t.id} className="flex items-center gap-1 border-t border-border first:border-t-0">
              <span className="-ml-2.5">
                <CheckButton checked={t.done} label={`${t.done ? "Untick" : "Tick"} ${t.title}`} onToggle={() => toggle(t)} cheer="Nice!" />
              </span>
              <span className="min-w-0 flex-1 py-2 text-[14.5px] leading-snug">
                <span className={`block font-medium ${t.done ? "text-muted line-through" : "text-ink"}`}>{t.title}</span>
                <span className="block text-[13px] text-ink-2">
                  {[t.share && formatAmount(t.share.value, t.share.unit), t.chain.length ? t.chain[0].title !== t.title && t.chain[0].title : "Your own"].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-[13px] whitespace-nowrap text-ink-2">{t.time ? formatTime(t.time) : "Any time"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[14px] text-ink-2">{day < today ? "No to-dos that day." : "Nothing here yet. Tap “To-dos” next to a task and it lands here, in your next free time."}</p>
      )}
      <Link href={day === today ? "/today" : `/calendar?view=day&date=${day}`} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-primary hover:text-primary-hover">
        <CalendarClock size={15} aria-hidden />
        {day === today ? "Open Today" : "Open the day"}
        <ArrowRight size={14} aria-hidden />
      </Link>
    </>
  );
}
