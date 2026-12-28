"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { components } from "@/lib/api/schema";
import { type ProgressPeriod, useProgress } from "@/lib/api/progress";
import { addDays, addMonths, formatLongDay, formatMonth, formatRange, isoWeek } from "@/lib/format";
import { areaText, areaTone, hours } from "@/lib/progress";
import { useQueryParams } from "@/lib/use-query-params";
import { useToday } from "@/lib/use-today";

import { InsightsCards } from "./insights-cards";
import { PatternsCard } from "./patterns-card";

type Report = components["schemas"]["ProgressReport"];
type Commitment = components["schemas"]["Commitment"];

const PERIODS: ProgressPeriod[] = ["day", "week", "month"];
const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

const STATUS: Record<Commitment["status"], { text: string; chip: string }> = {
  done: { text: "Done", chip: "bg-tint-sage text-green-ink" },
  on_track: { text: "On track", chip: "bg-tint-sky text-blue-ink" },
  behind: { text: "Behind", chip: "bg-tint-peach text-danger" },
  not_yet: { text: "Not yet", chip: "bg-surface-2 text-muted" },
};

const STAT_TINTS = ["bg-tint-lavender", "bg-tint-sky", "bg-tint-sage", "bg-tint-sand", "bg-tint-peach"];

export function ProgressView() {
  const [params, navigate] = useQueryParams();
  const today = useToday();
  const period = (PERIODS as string[]).includes(params.get("period") ?? "") ? (params.get("period") as ProgressPeriod) : "week";
  const dateParam = params.get("date");
  const anchor = dateParam && DATE_PARAM.test(dateParam) ? dateParam : today;
  const { data, isError, isPending } = useProgress(period, anchor);

  const shift = (by: 1 | -1) => {
    if (!anchor) return;
    const next = period === "month" ? addMonths(anchor, by) : addDays(anchor, by * (period === "week" ? 7 : 1));
    navigate({ date: next });
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow min-h-4 text-muted">{data && periodTitle(data)}</p>
          <h1 className="heading mt-1 text-4xl leading-tight md:text-[44px]">Planned vs achieved</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label={`Previous ${period}`} onClick={() => shift(-1)} className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink">
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button type="button" aria-label={`Next ${period}`} onClick={() => shift(1)} className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink">
            <ChevronRight size={18} aria-hidden />
          </button>
          <div className="flex rounded-full bg-surface-2 p-1" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => navigate({ period: p === "week" ? null : p })}
                className={`min-h-11 rounded-full px-4 text-[13px] font-medium capitalize md:min-h-9 ${
                  period === p ? "bg-segment text-ink shadow-card" : "text-ink-2 hover:text-ink"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <Link href="/review" className="btn btn-ghost min-h-11">
            Year in review
          </Link>
        </div>
      </header>

      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your progress. Try reloading.</p>
      ) : isPending || !data ? (
        <div className="grid gap-[18px]" aria-hidden>
          <div className="card h-32 animate-pulse" />
          <div className="card h-80 animate-pulse" />
        </div>
      ) : (
        <ReportBody report={data} />
      )}
    </>
  );
}

function periodTitle(r: Report): string {
  if (r.period === "day") return formatLongDay(r.start);
  if (r.period === "week") return `Week ${isoWeek(r.start)} · ${formatRange(r.start, r.end)}`;
  return formatMonth(r.start);
}

function ReportBody({ report }: { report: Report }) {
  const chartTitle =
    report.period === "day" ? "Today, hour by hour (focus)" : report.period === "week" ? "This week, day by day (focus hours)" : "This month, week by week (focus hours)";
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[1.2fr_repeat(4,1fr)]">
        <AchievedTile percent={report.achievement} />
        <Tile tint="bg-tint-lavender" label="Focus" value={hours(report.focus_done_minutes)} meta={`of ${hours(report.focus_planned_minutes)} planned`} />
        <Tile tint="bg-tint-sky" label="To-dos" value={`${report.todos_done} / ${report.todos_total}`} meta="done" />
        {report.stats.map((s, i) => (
          <Tile key={s.key} tint={STAT_TINTS[(i + 2) % STAT_TINTS.length]} label={s.label} value={s.value} meta={s.meta} />
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[18px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="card" aria-labelledby="bars-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="bars-heading" className="heading text-[25px]">
              {chartTitle}
            </h2>
            <span className="flex gap-3 text-xs text-ink-2">
              <span className="flex items-center gap-1.5">
                <i aria-hidden className="size-2.5 rounded-[3px] bg-border-strong" /> Planned
              </span>
              <span className="flex items-center gap-1.5">
                <i aria-hidden className="size-2.5 rounded-[3px] bg-primary" /> Achieved
              </span>
            </span>
          </div>
          <Bars report={report} />
        </section>

        <section className="card" aria-labelledby="area-heading">
          <h2 id="area-heading" className="heading mb-3 text-[25px]">
            By area
          </h2>
          {report.areas.length ? (
            <ul className="flex flex-col gap-3.5">
              {report.areas.map((a) => {
                const t = areaText(a);
                return (
                  <li key={a.key}>
                    <div className="mb-1.5 flex justify-between gap-3 text-[13px]">
                      <span className="truncate">{a.label}</span>
                      <span className="shrink-0 text-muted tabular-nums">
                        <b className="font-semibold text-ink">{t.done}</b> of {t.planned}
                      </span>
                    </div>
                    <ProgressBar percent={a.percent ?? 0} fill={areaTone(a)} label={`${a.label}: ${t.done} of ${t.planned}`} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Nothing planned for this period yet. Add time blocks on <Link href="/today" className="text-primary underline">Today</Link> or set goals with a number target.
            </p>
          )}
        </section>
      </div>

      <InsightsCards />
      <PatternsCard />

      <section className="card" aria-labelledby="commit-heading">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="commit-heading" className="heading text-[25px]">
            {report.period === "day" ? "Today’s goals" : report.period === "week" ? `Week ${isoWeek(report.start)} goals` : `${formatMonth(report.start).split(" ")[0]} goals`}
          </h2>
          <span className="text-[12.5px] text-muted">What you said you’d do, and what happened</span>
        </div>
        {report.commitments.length ? (
          <ul className="grid gap-x-6 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
            {report.commitments.map((c, i) => (
              <li key={`${c.title}-${i}`} className="flex min-h-14 items-center gap-3 border-t border-border py-2 first:border-t-0 md:[&:nth-child(-n+2)]:border-t-0 xl:[&:nth-child(-n+3)]:border-t-0">
                <span className={`chip min-w-[72px] justify-center ${STATUS[c.status].chip}`}>{STATUS[c.status].text}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">{c.title}</span>
                  <span className="block text-xs text-muted">{c.meta}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            No goals set for this {report.period}. <Link href="/plans?new=1" className="text-primary underline">Set one</Link>.
          </p>
        )}
      </section>
    </>
  );
}

function AchievedTile({ percent }: { percent: number | null }) {
  const value = percent ?? 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="col-span-2 flex items-center gap-4 rounded-tile bg-navy p-4 text-on-navy ring-1 ring-navy-border ring-inset md:col-span-1">
      <svg viewBox="0 0 64 64" className="size-16 shrink-0 -rotate-90" role="img" aria-label={percent === null ? "Nothing planned" : `${value}% achieved`}>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--nav-pill)" strokeWidth="7" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="var(--accent-amber)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`}
        />
      </svg>
      <div>
        <p className="heading text-3xl leading-none">{percent === null ? "–" : `${value}%`}</p>
        <p className="mt-1 text-[13px] font-semibold">Achieved</p>
        <p className="text-xs text-nav-muted">of what you planned</p>
      </div>
    </div>
  );
}

function Tile({ tint, label, value, meta }: { tint: string; label: string; value: ReactNode; meta: string }) {
  return (
    <div className={`rounded-tile p-4 ${tint}`}>
      <p className="text-xs font-semibold text-ink-2">{label}</p>
      <p className="heading mt-1 text-[28px] leading-none">{value}</p>
      <p className="mt-1.5 text-xs text-ink-2">{meta}</p>
    </div>
  );
}

function Bars({ report }: { report: Report }) {
  const max = Math.max(60, ...report.bars.flatMap((b) => [b.planned_minutes, b.achieved_minutes]));
  const dense = report.bars.length > 8;
  return (
    <ul className="flex h-[240px] items-end gap-1.5 md:gap-3" aria-label="Planned and achieved focus">
      {report.bars.map((b, i) => (
        <li
          key={`${b.label}-${b.start}`}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
          aria-label={`${b.label}: ${hours(b.achieved_minutes)} of ${hours(b.planned_minutes)} planned${b.future ? " (coming up)" : ""}`}
        >
          <span className={`mb-1 h-4 text-[11px] font-semibold tabular-nums ${dense ? "max-md:invisible" : ""} ${b.percent === null ? "" : b.percent >= 90 ? "text-green-ink" : b.percent >= 60 ? "text-paper-accent" : "text-danger"}`}>
            {b.future ? dense ? "" : <span className="font-medium text-muted max-md:hidden">Planned</span> : b.percent === null ? "" : `${b.percent}%`}
          </span>
          <div className="flex h-[180px] w-full items-end justify-center gap-0.5 md:gap-1" aria-hidden>
            <span className="grow-y w-full max-w-7 rounded-t-[6px] bg-border-strong" style={{ height: `${(b.planned_minutes / max) * 100}%` }} />
            {!b.future && (
              <span className="grow-y w-full max-w-7 rounded-t-[6px] bg-primary" style={{ height: `${(b.achieved_minutes / max) * 100}%` }} />
            )}
          </div>
          <span className={`mt-1.5 truncate text-[11.5px] font-medium ${dense ? "max-md:text-[10px]" : ""} ${dense && i % 2 ? "max-md:invisible" : ""}`}>
            {dense ? b.label.replace(" ", "") : b.label}
          </span>
          {!dense && (
            <span className="hidden text-[10.5px] text-muted tabular-nums md:block">
              {hours(b.achieved_minutes)} / {hours(b.planned_minutes)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
