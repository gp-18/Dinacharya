"use client";

import { ArrowRight, Flame } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/ui/toast";
import type { WeekPlanDraft } from "@/lib/api";
import { useCarryIntoWeek } from "@/lib/api/planning";
import { useToday } from "@/lib/use-today";
import { slipNote } from "@/lib/week-plan";

type Review = WeekPlanDraft["review"];

/** Each habit's week: days kept of days planned, and the streak it ended on. */
export function WeekHabits({ habits }: { habits: Review["habits"] }) {
  if (!habits.length) return null;
  return (
    <section className="mt-3 rounded-[16px] bg-surface-2 px-4 py-3" aria-labelledby="week-habits-h">
      <h2 id="week-habits-h" className="text-[13px] font-semibold text-ink">
        Habits
      </h2>
      <ul className="mt-1 grid gap-x-6 md:grid-cols-2">
        {habits.map((h, i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-1 text-[13px]">
            <span className="min-w-0 truncate text-ink">{h.name}</span>
            <span className="flex shrink-0 items-center gap-3 text-ink-2 tabular-nums">
              {h.done} of {h.planned}
              <span className="flex w-12 items-center justify-end gap-1" aria-label={`streak ${h.streak} ${h.streak_unit === "w" ? "weeks" : "days"}`}>
                <Flame size={13} aria-hidden className={h.streak ? "text-amber" : "text-muted"} />
                {h.streak}
                {h.streak_unit}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What didn't get done, with one tap to spread it over the week being planned. */
export function CarryOver({ todos, start, daysOff }: { todos: Review["open_todos"]; start: string | null; daysOff: number[] }) {
  const today = useToday();
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const carry = useCarryIntoWeek(start);
  if (!todos.length || !today) return null;
  // Something planned for later this week may still get done, so it starts unticked.
  const chosen = todos.filter((t) => picks[t.id] ?? t.date <= today);

  return (
    <section className="mt-3 rounded-[16px] bg-surface-2 px-4 py-3" aria-labelledby="carry-h">
      <h2 id="carry-h" className="text-[13px] font-semibold text-ink">
        Not done yet
      </h2>
      <ul className="mt-1">
        {todos.map((t) => (
          <li key={t.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                checked={chosen.includes(t)}
                onChange={(e) => setPicks({ ...picks, [t.id]: e.target.checked })}
              />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-x-3 gap-y-0.5 py-1.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 text-[14px] break-words text-ink">{t.title}</span>
                <span className={`shrink-0 text-xs ${t.times_moved >= 3 ? "rounded-full bg-tint-peach px-2 py-0.5 font-medium text-ink" : "text-muted"}`}>
                  {slipNote(t)}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary mt-2"
        disabled={!chosen.length || carry.isPending}
        onClick={() =>
          carry.mutate(
            { ids: chosen.map((t) => t.id), days_off: daysOff },
            {
              onSuccess: (r) => toast(`${r.moved} moved, spread over ${r.days} ${r.days === 1 ? "day" : "days"}`),
              onError: (error) => toast(error.message, "error"),
            },
          )
        }
      >
        <ArrowRight size={16} aria-hidden /> {carry.isPending ? "Moving…" : `Carry ${chosen.length} into the week`}
      </button>
    </section>
  );
}
