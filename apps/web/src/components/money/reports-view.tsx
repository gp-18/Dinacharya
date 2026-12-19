"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { MoneyReport } from "@/lib/api";
import { formatDay, formatMonth } from "@/lib/format";
import { rupees } from "@/lib/money";
import { prefersReducedMotion } from "@/lib/use-now";

import { CategoryBars } from "./overview-cards";

const TOOLTIP = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--ink)", fontSize: 12 },
  cursor: { fill: "var(--surface-2)" },
};
const AXIS = { tickLine: false, axisLine: false, tick: { fill: "var(--muted)", fontSize: 12 } };
const short = (n: number) => (n >= 100000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/** Reports (SPEC 3.10): category bars, daily spend, merchants, last 6 months, income vs expense. */
export function ReportsView({ report }: { report: MoneyReport | undefined }) {
  if (!report) return <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading reports" />;
  const animate = !prefersReducedMotion();
  const daily = report.daily.map((d) => ({ ...d, label: Number(d.date.slice(8)) }));
  const months = report.months.map((m) => ({ ...m, label: formatMonth(m.month).slice(0, 3) }));
  const spentTotal = report.daily.reduce((s, d) => s + d.spent, 0);
  const busiest = report.daily.reduce((a, b) => (b.spent > a.spent ? b : a), report.daily[0]);

  return (
    <div className="grid gap-[18px] lg:grid-cols-2">
      <section className="card lg:col-span-2" aria-labelledby="daily-heading">
        <h2 id="daily-heading" className="heading text-[25px]">
          Daily spend · {formatMonth(report.month)}
        </h2>
        <p className="mb-2 text-xs text-muted">
          {rupees(spentTotal)} in all{busiest && busiest.spent > 0 ? ` · most on ${formatDay(busiest.date)} (${rupees(busiest.spent)})` : ""}
        </p>
        <div role="img" aria-label={`Daily spending in ${formatMonth(report.month)}, ${rupees(spentTotal)} in all`} className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={16} />
              <YAxis {...AXIS} width={44} tickFormatter={short} />
              <Tooltip {...TOOLTIP} labelFormatter={(_, p) => (p?.[0] ? formatDay(p[0].payload.date) : "")} formatter={(v) => [rupees(Number(v)), "Spent"]} />
              <Bar dataKey="spent" fill="var(--accent-coral)" radius={[4, 4, 0, 0]} isAnimationActive={animate} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card" aria-labelledby="months-heading">
        <h2 id="months-heading" className="heading mb-2 text-[25px]">
          Income vs expense, last 6 months
        </h2>
        <div role="img" aria-label="Income and expenses for the last six months" className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={months} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" {...AXIS} />
              <YAxis {...AXIS} width={44} tickFormatter={short} />
              <Tooltip {...TOOLTIP} formatter={(v, name) => [rupees(Number(v)), name === "income" ? "Income" : "Expenses"]} />
              <Legend formatter={(v) => (v === "income" ? "Income" : "Expenses")} wrapperStyle={{ fontSize: 12, color: "var(--ink-2)" }} />
              <Bar dataKey="income" fill="var(--accent-green)" radius={[4, 4, 0, 0]} isAnimationActive={animate} />
              <Bar dataKey="expenses" fill="var(--accent-coral)" radius={[4, 4, 0, 0]} isAnimationActive={animate} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <table className="sr-only">
          <caption>Income and expenses by month</caption>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{formatMonth(m.month)}</th>
                <td>{rupees(m.income)}</td>
                <td>{rupees(m.expenses)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card" aria-labelledby="merchants-heading">
        <h2 id="merchants-heading" className="heading mb-2 text-[25px]">
          Top merchants
        </h2>
        {report.merchants.length === 0 ? (
          <p className="text-sm text-ink-2">Add a note to entries to see where money goes.</p>
        ) : (
          <ol>
            {report.merchants.map((m, i) => (
              <li key={m.merchant} className="flex min-h-11 items-center gap-3 border-t border-border first:border-t-0">
                <span className="w-5 text-xs text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{m.merchant}</span>
                <span className="text-xs text-muted">{m.count}×</span>
                <span className="font-mono text-[13px] font-semibold tabular-nums">{rupees(m.spent)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="lg:col-span-2">
        <CategoryBars rows={report.by_category} title="By category" />
      </div>
    </div>
  );
}
