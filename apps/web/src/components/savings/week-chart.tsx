"use client";

import { Check } from "lucide-react";

import { confirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import type { SavingsChallenge } from "@/lib/api";
import { useResetChallenge, useTickWeek } from "@/lib/api/savings";
import { formatDay, formatRange, type IsoDate } from "@/lib/format";
import { rupees } from "@/lib/money";
import { type CellState, cellState, dueShort } from "@/lib/savings";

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

/** The 52 boxes, like the paper chart, each with the Saturday it's due. Tap to tick or untick, in any order. */
export function WeekChart({ challenge: c, today }: { challenge: SavingsChallenge; today: IsoDate }) {
  const tick = useTickWeek();
  const reset = useResetChallenge();
  const toggle = (week: number, saved: boolean) => tick.mutate({ week, saved, today }, { onError: (error) => toast(error.message, "error") });

  const startOver = async () => {
    if (!(await confirm({ title: "Start over?", body: `The ${c.weeks_saved} ticked weeks will be cleared. This can’t be undone.`, action: "Start over" }))) return;
    reset.mutate(undefined, { onSuccess: () => toast("Challenge cleared"), onError: (error) => toast(error.message, "error") });
  };

  return (
    <section className="card" aria-labelledby="chart-heading">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="chart-heading" className="heading text-[25px]">
            The chart
          </h2>
          <p className="text-xs text-muted">Each box shows the Saturday to add it by. Tap it when the money is put away; any order counts.</p>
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
      <ol className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-7 lg:grid-cols-13">
        {c.weeks.map((w) => {
          const state = cellState(w, c.current_week);
          const saved = state === "saved";
          return (
            <li key={w.week}>
              <button
                type="button"
                aria-pressed={saved}
                aria-label={`Week ${w.week}, ${formatRange(w.starts_on, w.due_on)}, ${rupees(w.amount)}${saved ? ", saved" : ""}${state === "now" ? ", this week" : ""}`}
                title={saved && w.saved_on ? `Saved on ${formatDay(w.saved_on)}` : `${formatRange(w.starts_on, w.due_on)} · add by ${formatDay(w.due_on)}`}
                onClick={() => toggle(w.week, !saved)}
                className={`relative flex min-h-[68px] w-full flex-col items-center justify-center gap-0.5 rounded-[12px] border px-1 transition-[transform,background-color,border-color,color] duration-200 hover:-translate-y-0.5 active:scale-95 ${CELL[state]}`}
              >
                <span className="text-[10.5px] font-semibold tracking-wide opacity-75">W{w.week}</span>
                <span className="font-mono text-[12.5px] font-semibold tabular-nums">{rupees(w.amount)}</span>
                <span className="text-[10.5px] opacity-75">{dueShort(w)}</span>
                {saved && <Check size={12} strokeWidth={3} aria-hidden className="pop absolute top-1 right-1" />}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex justify-end">
        <button type="button" className="text-xs font-medium text-muted underline underline-offset-2 hover:text-danger" onClick={startOver} disabled={reset.isPending}>
          Start over
        </button>
      </div>
    </section>
  );
}
