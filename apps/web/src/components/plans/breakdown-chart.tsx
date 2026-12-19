"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { Breakdown } from "@/lib/api";
import { formatAmount, formatDay, type IsoDate } from "@/lib/format";
import { prefersReducedMotion } from "@/lib/use-now";

/** Cumulative planned (dashed) vs actual (solid) over the goal's period. */
export function BreakdownChart({ breakdown, today }: { breakdown: Breakdown; today: IsoDate }) {
  const data = breakdown.chart.map((p) => ({ ...p, label: Number(p.date.slice(8)) }));
  const last = breakdown.chart.findLast((p) => p.actual !== null);
  const summary =
    `Planned vs actual for ${breakdown.title}: plan ends at ${formatAmount(breakdown.chart.at(-1)?.planned ?? 0, breakdown.unit)}` +
    (last ? `, ${formatAmount(last.actual ?? 0, breakdown.unit)} done by ${formatDay(last.date)}` : "");
  const animate = !prefersReducedMotion();
  const showToday = today >= breakdown.period_start && today <= breakdown.period_end;

  return (
    <figure className="m-0">
      <figcaption className="mb-2 flex flex-wrap items-center gap-4 text-[13px] font-semibold">
        Planned vs actual, cumulative
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <span aria-hidden className="inline-block w-5 border-t-2 border-dashed border-muted" /> Plan
        </span>
        <span className="flex items-center gap-1.5 text-xs font-medium text-violet-ink">
          <span aria-hidden className="inline-block w-5 border-t-2 border-violet" /> Actual
        </span>
      </figcaption>
      <div role="img" aria-label={summary} className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} width={44} />
            <Tooltip
              contentStyle={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                color: "var(--ink)",
                fontSize: 12,
              }}
              labelFormatter={(_, payload) => (payload?.[0] ? formatDay(payload[0].payload.date) : "")}
              formatter={(value, name) => [formatAmount(Number(value), breakdown.unit), name === "planned" ? "Plan" : "Actual"]}
            />
            {showToday && (
              <ReferenceLine x={Number(today.slice(8))} stroke="var(--border-strong)" label={{ value: "Today", position: "insideTopRight", fill: "var(--muted)", fontSize: 12 }} />
            )}
            <Line type="monotone" dataKey="planned" stroke="var(--muted)" strokeDasharray="5 5" strokeWidth={2} dot={false} isAnimationActive={animate} />
            <Line type="monotone" dataKey="actual" stroke="var(--accent-violet)" strokeWidth={3} dot={false} connectNulls={false} isAnimationActive={animate} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
