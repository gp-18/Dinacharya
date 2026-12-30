"use client";

import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { GoalDialog } from "@/components/goals/goal-dialog";
import { BreakdownCard } from "@/components/plans/breakdown-card";
import { ClimbCard } from "@/components/plans/climb-card";
import { DayPanel } from "@/components/plans/tree/day-panel";
import { MonthPanel } from "@/components/plans/tree/month-panel";
import { MonthTree } from "@/components/plans/tree/month-tree";
import { WeekPanel, weekInputId } from "@/components/plans/tree/week-panel";
import { TripsSection } from "@/components/plans/trips";
import type { Goal, MonthPlan } from "@/lib/api";
import { useMonthPlan } from "@/lib/api/plans";
import { addMonths, daysBetween, formatMonth, type IsoDate } from "@/lib/format";
import { defaultSelection, monthGoals, openWeek, type Selection } from "@/lib/goal-tree";
import { useQueryParams } from "@/lib/use-query-params";
import { useToday } from "@/lib/use-today";

const MONTH_PARAM = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Plans (SPEC 3.4): the goals tree, then the numbers day by day, the climb and trips. */
export function PlansView() {
  const [params, navigate] = useQueryParams();
  const today = useToday();
  const monthParam = params.get("month");
  const month = monthParam && MONTH_PARAM.test(monthParam) ? `${monthParam}-01` : null;
  const { data: plan, isError, isPlaceholderData } = useMonthPlan(today, month);
  /** What was clicked, and in which month: another month starts from its own default. */
  const [chosen, setChosen] = useState<{ month: IsoDate; selection: Selection } | null>(null);

  const go = (by: number) => plan && navigate({ month: addMonths(plan.month, by).slice(0, 7), open: null, new: null });
  const current = plan && today && plan.start <= today && today <= plan.end;
  const left = current ? daysBetween(today, plan.end) + 1 : null;
  const selection = plan && today ? (chosen?.month === plan.month ? chosen.selection : asked(plan, today, params)) : null;
  const select = (next: Selection) => plan && setChosen({ month: plan.month, selection: next });

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow min-h-4 text-muted">
            {plan && formatMonth(plan.month)}
            {left !== null && ` · ${left} ${left === 1 ? "day" : "days"} left`}
          </p>
          <h1 className="heading mt-1 text-4xl leading-tight md:text-[44px]">Plans and goals</h1>
          <p className="mt-1 text-[14.5px] text-ink-2">Open a week for its days, then a day to pick what you’ll do.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full bg-surface-2 p-1" role="group" aria-label="Month">
            <MonthButton label="Previous month" onClick={() => go(-1)}>
              <ChevronLeft size={18} aria-hidden />
            </MonthButton>
            <button
              type="button"
              onClick={() => {
                setChosen(null);
                navigate({ month: null, open: null, new: null });
              }}
              className="min-h-11 rounded-full px-3 text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              Today
            </button>
            <MonthButton label="Next month" onClick={() => go(1)}>
              <ChevronRight size={18} aria-hidden />
            </MonthButton>
          </div>
          <Link href="/week-plan" className="btn btn-ghost">
            <CalendarCheck size={18} aria-hidden />
            Plan the week
          </Link>
        </div>
      </header>

      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your goals. Try reloading.</p>
      ) : !plan || !today || !selection ? (
        <TreeSkeleton />
      ) : (
        <PlanBody key={plan.month} plan={plan} today={today} selection={selection} onSelect={select} stale={isPlaceholderData} addFirst={params.get("new") === "1"} />
      )}

      {today && <TripsSection today={today} />}
    </>
  );
}

/** What a link asks for (?open=week, ?new=1 to add a goal), or where the tree opens by itself. */
function asked(plan: MonthPlan, today: IsoDate, params: URLSearchParams): Selection {
  if (params.get("open") === "month" || params.get("new") === "1") return { at: "month" };
  if (params.get("open") === "week" && plan.start <= today && today <= plan.end) return { at: "week", date: today };
  return defaultSelection(plan, today);
}

type BodyProps = { plan: MonthPlan; today: IsoDate; selection: Selection; onSelect: (selection: Selection) => void; stale: boolean; addFirst: boolean };

function PlanBody({ plan, today, selection, onSelect, stale, addFirst }: BodyProps) {
  const [editing, setEditing] = useState<Goal | null>(null);
  const week = openWeek(plan, selection);
  const showsMonth = !week;
  // Keep an open goal fresh after saves (steps, logs) by reading it from the latest plan.
  const goal = editing && (plan.goals.find((g) => g.id === editing.id) ?? editing);

  /** Opens a box and puts the cursor in its line to add a goal. */
  const openAt = (next: Selection, inputId: string) => {
    onSelect(next);
    requestAnimationFrame(() => document.getElementById(inputId)?.focus());
  };

  useEffect(() => {
    if (addFirst && showsMonth) document.getElementById("add-month-goal")?.focus();
  }, [addFirst, showsMonth]);

  return (
    <div className={`flex flex-col gap-5 transition-opacity ${stale ? "opacity-60" : ""}`} aria-busy={stale}>
      <MonthTree plan={plan} today={today} selection={selection} onSelect={onSelect}>
        {!week ? (
          <MonthPanel plan={plan} today={today} onOpen={setEditing} />
        ) : selection.at === "day" ? (
          <DayPanel
            plan={plan}
            week={week}
            day={selection.date}
            today={today}
            onOpen={setEditing}
            onWeek={(goalId) => openAt({ at: "week", date: week.start }, weekInputId(goalId))}
            onMonth={() => openAt({ at: "month" }, "add-month-goal")}
          />
        ) : (
          <WeekPanel plan={plan} week={week} today={today} onOpen={setEditing} onMonth={() => openAt({ at: "month" }, "add-month-goal")} />
        )}
      </MonthTree>
      <BreakdownCard goals={plan.goals} today={today} />
      {monthGoals(plan).length > 0 && <ClimbCard goals={plan.goals} month={plan.month} />}
      <GoalDialog goal={goal} onClose={() => setEditing(null)} today={today} />
    </div>
  );
}

function TreeSkeleton() {
  return (
    <div className="card flex flex-col items-center gap-10" aria-hidden>
      <div className="h-32 w-full max-w-[600px] animate-pulse rounded-[22px] bg-surface-2" />
      <div className="grid w-full gap-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-[18px] bg-surface-2 lg:h-28" />
        ))}
      </div>
    </div>
  );
}

function MonthButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface hover:text-ink">
      {children}
    </button>
  );
}
