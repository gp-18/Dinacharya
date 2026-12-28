"use client";

import { Lightbulb } from "lucide-react";

import { usePatterns } from "@/lib/api/planning";
import { patternText } from "@/lib/progress";

/** Patterns (SPEC 3.5): how your days differ with sleep, workouts and focus, last 8 weeks. */
export function PatternsCard() {
  const { data, isPending, isError } = usePatterns();
  if (isError) return <p className="card text-sm text-danger">Couldn’t load your patterns.</p>;
  if (isPending) return <div className="card h-40 animate-pulse" aria-hidden />;
  return (
    <section className="card" aria-labelledby="patterns-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="patterns-h" className="heading text-[25px]">
          Patterns
        </h2>
        <span className="text-[12.5px] text-muted">Last {data.window_days / 7} weeks</span>
      </div>
      {data.items.length ? (
        <>
          <ul className="mt-3 flex flex-col gap-2">
            {data.items.map((p) => (
              <li key={p.key} className="flex gap-2.5 rounded-[14px] bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-ink">
                <Lightbulb size={16} aria-hidden className="mt-0.5 shrink-0 text-amber" />
                <span>
                  {patternText(p)}
                  <span className="text-muted">
                    {" "}
                    ({p.days_with} days against {p.days_without})
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-muted">These go together in your days; one doesn’t prove the other causes it.</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">
          {data.days_logged < 10
            ? "Log sleep on Health, your mood in the journal and use the focus timer for a couple of weeks; patterns show up here."
            : "No clear differences yet. Keep logging: patterns need at least 5 days on each side."}
        </p>
      )}
    </section>
  );
}
