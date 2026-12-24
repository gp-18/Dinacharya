"use client";

import { Check } from "lucide-react";

import { toast } from "@/components/ui/toast";
import type { SavingsChallenge } from "@/lib/api";
import { useTickWeek } from "@/lib/api/savings";
import { formatDay, type IsoDate } from "@/lib/format";
import { rupees } from "@/lib/money";
import { type CellState, cellState } from "@/lib/savings";

const CELL: Record<CellState, string> = {
  saved: "border-transparent bg-cell-hit text-cell-on-hit",
  now: "border-amber bg-tint-sand text-paper-ink ring-2 ring-amber/30",
  open: "border-border bg-surface-2 text-ink-2 hover:border-border-strong hover:text-ink",
};
const LEGEND: { state: CellState; label: string }[] = [
  { state: "saved", label: "Saved" },
  { state: "now", label: "This week" },
  { state: "open", label: "Open" },
];

/** The 52 boxes, like the paper chart: tap any box to tick or untick it, in any order. */
export function WeekChart({ challenge: c, today }: { challenge: SavingsChallenge; today: IsoDate }) {
  const tick = useTickWeek();
  const toggle = (week: number, saved: boolean) =>
    tick.mutate({ id: c.id, week, saved, today }, { onError: (error) => toast(error.message, "error") });

  return (
    <section className="card" aria-labelledby="chart-heading">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="chart-heading" className="heading text-[25px]">
            The chart
          </h2>
          <p className="text-xs text-muted">Tap a box when its money is put away. Any order counts: tick as many boxes as weeks gone by.</p>
        </div>
        <ul className="flex flex-wrap gap-3 text-xs text-ink-2">
          {LEGEND.map(({ state, label }) => (
            <li key={state} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-3.5 rounded-[4px] border ${CELL[state]}`} />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <ol className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-13">
        {c.weeks.map((w) => {
          const state = cellState(w, c.current_week);
          const saved = state === "saved";
          return (
            <li key={w.week}>
              <button
                type="button"
                aria-pressed={saved}
                aria-label={`Week ${w.week}, ${rupees(w.amount)}${saved ? ", saved" : ""}${state === "now" ? ", this week" : ""}`}
                title={saved && w.saved_on ? `Saved on ${formatDay(w.saved_on)}` : `Week of ${formatDay(w.starts_on)}`}
                onClick={() => toggle(w.week, !saved)}
                className={`relative flex min-h-14 w-full flex-col items-center justify-center rounded-[12px] border px-1 transition-[transform,background-color,border-color,color] duration-200 hover:-translate-y-0.5 active:scale-95 ${CELL[state]}`}
              >
                <span className="text-[10.5px] font-semibold tracking-wide opacity-75">W{w.week}</span>
                <span className="font-mono text-[12.5px] font-semibold tabular-nums">{rupees(w.amount)}</span>
                {saved && <Check key="tick" size={12} strokeWidth={3} aria-hidden className="pop absolute top-1 right-1" />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
