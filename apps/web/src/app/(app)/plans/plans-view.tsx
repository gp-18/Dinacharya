"use client";

import { ChevronLeft, ChevronRight, Mountain, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { GoalDialog } from "@/components/goals/goal-dialog";
import { GoalTree } from "@/components/goals/goal-tree";
import type { Goal } from "@/lib/api";
import { useGoals } from "@/lib/api/goals";
import { addMonths, daysBetween, formatMonth, monthEnd, monthStart } from "@/lib/format";
import { useToday } from "@/lib/use-today";

const MONTH_PARAM = /^\d{4}-(0[1-9]|1[0-2])$/;

type Editing = { goal: Goal | null } | null;

export function PlansView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const today = useToday();
  const monthParam = params.get("month");
  const month = monthParam && MONTH_PARAM.test(monthParam) ? `${monthParam}-01` : today && monthStart(today);
  const { data: goals, isPending, isError } = useGoals(month, month && monthEnd(month));
  const [editing, setEditing] = useState<Editing>(null);

  const wantsNew = params.get("new") === "1";
  const dialog: Editing = editing ?? (wantsNew ? { goal: null } : null);
  // Keep an open goal fresh after saves (steps, logs) by reading it from the latest list.
  const current = dialog?.goal ? (goals?.find((g) => g.id === dialog.goal!.id) ?? dialog.goal) : null;

  const navigate = (query: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(query)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const closeDialog = () => {
    setEditing(null);
    if (wantsNew) navigate({ new: null });
  };

  const isThisMonth = today !== null && month === monthStart(today);
  const left = today && month && isThisMonth ? daysBetween(today, monthEnd(month)) : null;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow min-h-4 text-muted">
            {month && formatMonth(month)}
            {left !== null && ` · ${left} ${left === 1 ? "day" : "days"} left`}
          </p>
          <h1 className="heading mt-1 text-4xl leading-tight md:text-[44px]">Plans and goals</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full bg-surface-2 p-1" role="group" aria-label="Month">
            <MonthButton label="Previous month" onClick={() => month && navigate({ month: addMonths(month, -1).slice(0, 7) })}>
              <ChevronLeft size={18} aria-hidden />
            </MonthButton>
            <button
              type="button"
              onClick={() => navigate({ month: null })}
              disabled={isThisMonth}
              className="min-h-11 rounded-full px-3 text-[13px] font-medium text-ink-2 enabled:hover:text-ink disabled:text-muted"
            >
              This month
            </button>
            <MonthButton label="Next month" onClick={() => month && navigate({ month: addMonths(month, 1).slice(0, 7) })}>
              <ChevronRight size={18} aria-hidden />
            </MonthButton>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ goal: null })} disabled={!today}>
            <Plus size={18} aria-hidden />
            New goal
          </button>
        </div>
      </header>

      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your goals. Try reloading.</p>
      ) : isPending || !today || !month ? (
        <div className="card h-64 animate-pulse" aria-hidden />
      ) : goals.length === 0 ? (
        <EmptyState
          icon={Mountain}
          title={`No goals for ${formatMonth(month)}`}
          action={
            <button type="button" className="btn btn-primary" onClick={() => setEditing({ goal: null })}>
              <Plus size={18} aria-hidden />
              Set a goal
            </button>
          }
        >
          Start with one monthly goal, then break it into weeks and days. Each day’s share shows up on Today as a to-do.
        </EmptyState>
      ) : (
        <section className="card" aria-labelledby="tree-heading">
          <h2 id="tree-heading" className="heading mb-1.5 text-[25px]">
            Month → week → today
          </h2>
          <GoalTree goals={goals} today={today} onOpen={(goal) => setEditing({ goal })} />
        </section>
      )}

      {today && month && (
        <GoalDialog open={dialog !== null} onClose={closeDialog} goal={current} today={today} month={month} />
      )}
    </>
  );
}

function MonthButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface hover:text-ink"
    >
      {children}
    </button>
  );
}
