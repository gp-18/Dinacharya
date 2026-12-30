"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { DateField } from "@/components/ui/date-field";
import type { MoodOverview, MoodPeriod } from "@/lib/api";
import { useJournalDay, useJournalEntries, useMoodOverview } from "@/lib/api/journal";
import { addDays, formatDay, formatLongDay, type IsoDate, parseDate } from "@/lib/format";
import { useDebounced } from "@/lib/use-debounced";
import { prefersReducedMotion } from "@/lib/use-now";
import { useQueryParams } from "@/lib/use-query-params";
import { useToday } from "@/lib/use-today";
import { MOODS, moodBg, moodLabel, yearInPixels } from "@/lib/wellbeing";

import { MoodWeek } from "./mood-week";
import { EntryForm, QUESTIONS } from "./today-entry";

const TOOLTIP = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--ink)", fontSize: 12 },
};
const AXIS = { tickLine: false, axisLine: false, tick: { fill: "var(--muted)", fontSize: 11 } };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Journal (SPEC 3.12): tonight's entry, past entries with a reader, weekly mood and a year in pixels. */
export function JournalView() {
  const today = useToday();
  const [params, setParams] = useQueryParams();
  const writing = params.get("write") ?? today;
  const reading = params.get("date");
  const entry = useJournalDay(writing);
  const mood = useMoodOverview();

  if (!today) return <h1 className="heading text-4xl md:text-[42px]">Journal</h1>;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="eyebrow">{formatLongDay(today)}</p>
        <h1 className="heading text-4xl text-ink md:text-[42px]">Journal</h1>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {entry.data ? (
          <EntryForm key={`${entry.data.date}:${entry.data.exists}`} entry={entry.data} today={today} streak={mood.data?.streak ?? 0} />
        ) : (
          <div className="card h-[560px] animate-pulse" aria-busy />
        )}
        <MoodLine data={mood.data} />
      </div>
      <PastEntries
        today={today}
        reading={reading}
        onRead={(date) => setParams({ date })}
        onEdit={(date) => {
          setParams({ write: date === today ? null : date });
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
      {mood.data && <WeeklyMood data={mood.data} />}
      {mood.data && <YearInPixels data={mood.data} year={Number(today.slice(0, 4))} />}
    </div>
  );
}

function MoodLine({ data }: { data: MoodOverview | undefined }) {
  const points = (data?.last30 ?? []).map((d) => ({ ...d, label: formatDay(d.date) }));
  const values = points.filter((p) => p.mood !== null).map((p) => p.mood as number);
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return (
    <section className="card" aria-labelledby="mood30-h">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="mood30-h" className="heading text-[25px]">
          Mood, last 30 days
        </h2>
        <span className="text-xs text-muted">Average: {avg === null ? "—" : moodLabel(Math.round(avg))}</span>
      </div>
      <div role="img" aria-label={`Daily mood for the last 30 days${avg ? `, average ${avg.toFixed(1)}` : ""}`} className="h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={40} />
            <YAxis {...AXIS} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickFormatter={(v: number) => moodLabel(v) ?? ""} width={52} />
            <Tooltip {...TOOLTIP} formatter={(v) => [moodLabel(Number(v)), "Mood"]} />
            <Line
              type="linear"
              dataKey="mood"
              stroke="var(--accent-violet)"
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={!prefersReducedMotion()}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function PastEntries({
  today,
  reading,
  onRead,
  onEdit,
}: {
  today: IsoDate;
  reading: string | null;
  onRead: (date: string) => void;
  onEdit: (date: string) => void;
}) {
  const [q, setQ] = useState("");
  const entries = useJournalEntries(useDebounced(q.trim(), 250));
  const items = entries.data?.pages.flatMap((p) => p.items) ?? [];
  const current = reading ?? items[0]?.date ?? addDays(today, -1);

  return (
    <section className="card" aria-labelledby="past-h">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="past-h" className="heading text-[25px]">
          Past entries
        </h2>
        <label className="relative">
          <span className="sr-only">Search your journal</span>
          <Search size={14} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your journal" className="field h-10 w-60 pl-8 text-[13px]" />
        </label>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
        <div>
          {items.length === 0 && !entries.isFetching && <p className="text-[13px] text-muted">{q ? "Nothing matches" : "Earlier days show up here"}</p>}
          <ul className="flex max-h-[520px] flex-col gap-1 overflow-y-auto pr-1">
            {items.map((e) => (
              <li key={e.date}>
                <button
                  type="button"
                  onClick={() => onRead(e.date)}
                  aria-current={e.date === current || undefined}
                  className={`flex w-full items-start gap-2.5 rounded-tile px-3 py-2.5 text-left ${e.date === current ? "bg-surface-2" : "hover:bg-surface-2"}`}
                >
                  <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${moodBg(e.mood)}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">
                      {e.date === addDays(today, -1) ? `Yesterday · ${formatDay(e.date)}` : e.date === today ? `Today · ${formatDay(e.date)}` : formatLongDay(e.date)}
                    </span>
                    <span className="block truncate text-[12px] text-muted">{e.first_line || "Mood only"}</span>
                  </span>
                  <span className="text-[11.5px] text-muted">{moodLabel(e.mood)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {entries.hasNextPage && (
              <button type="button" className="btn btn-ghost min-h-9" onClick={() => void entries.fetchNextPage()}>
                Show older
              </button>
            )}
            <label className="flex items-center gap-2 text-[12px] whitespace-nowrap text-muted">
              Jump to
              <DateField max={today} value={current} onChange={(v) => v && onRead(v)} className="field h-9 text-[12px]" />
            </label>
          </div>
        </div>
        <Reader date={current} today={today} onRead={onRead} onEdit={onEdit} />
      </div>
    </section>
  );
}

function Reader({ date, today, onRead, onEdit }: { date: IsoDate; today: IsoDate; onRead: (d: string) => void; onEdit: (d: string) => void }) {
  const day = useJournalDay(date);
  const e = day.data;
  return (
    <article className="rounded-tile border border-paper-border bg-paper p-4 text-paper-ink" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="heading text-[22px]">{date === addDays(today, -1) ? `Yesterday · ${formatDay(date)}` : formatLongDay(date)}</h3>
        {e?.mood && <span className={`chip ${moodBg(e.mood)} text-cell-on-mark`}>Mood: {moodLabel(e.mood)}</span>}
      </div>
      {!e?.exists ? (
        <p className="mt-3 text-[13px] text-paper-muted">Nothing written that day.</p>
      ) : (
        <dl className="mt-2 flex flex-col">
          {QUESTIONS.filter((q) => e[q.key]).map((q) => (
            <div key={q.key} className="border-b border-paper-border py-2.5 last:border-b-0">
              <dt className="text-[12px] font-semibold text-paper-accent">{q.short}</dt>
              <dd className="mt-0.5 text-[13.5px] whitespace-pre-line">{e[q.key]}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost min-h-9 bg-surface" onClick={() => onRead(addDays(date, -1))}>
          Earlier day
        </button>
        <button type="button" className="btn btn-ghost min-h-9 bg-surface" disabled={date >= today} onClick={() => onRead(addDays(date, 1))}>
          Later day
        </button>
        <button type="button" className="btn btn-ghost min-h-9 bg-surface" onClick={() => onEdit(date)}>
          {e?.exists ? "Edit" : "Write"} this day
        </button>
      </div>
    </article>
  );
}

function PeriodLine({ period, label }: { period: MoodPeriod; label: string }) {
  return (
    <div>
      <p className="text-[12px] text-muted">
        {label} · {formatDay(period.start)} – {formatDay(period.end)}
      </p>
      <p className="mt-1">
        <span className="heading text-[34px] text-green-ink">{period.word ?? "—"}</span>{" "}
        {period.average !== null && <span className="text-sm text-muted">{period.average} / 5</span>}
      </p>
    </div>
  );
}

/** "14 / Dec" on two short lines, so eight weeks fit a 320px phone. */
function WeekLabel({ start, current }: { start: string; current: boolean }) {
  const date = parseDate(start);
  return (
    <span className="flex flex-col items-center text-[11px] leading-tight text-muted">
      <span>{current ? "This" : date.getUTCDate()}</span>
      <span>{current ? "wk" : date.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}</span>
    </span>
  );
}

function WeeklyMood({ data }: { data: MoodOverview }) {
  const { week } = data;
  const max = 5;
  return (
    <section className="card" aria-labelledby="weekly-h">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="weekly-h" className="heading text-[25px]">
          Weekly mood
        </h2>
        <span className="text-xs text-muted">Worked out from your daily moods</span>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <PeriodLine period={week} label="This week" />
          <div className="mt-3">
            <MoodWeek days={week.days} />
          </div>
          <p className="mt-3 text-[12.5px] text-ink-2">
            {week.best && week.worst && week.best.date !== week.worst.date
              ? `Best day: ${formatDay(week.best.date)} (${moodLabel(week.best.mood)}). Lowest: ${formatDay(week.worst.date)} (${moodLabel(week.worst.mood)}).`
              : "Pick a mood each day to see your best and lowest days."}
          </p>
          <div className="mt-4">
            <PeriodLine period={data.month} label="This month" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-[12px] text-muted">Last 8 weeks (average daily mood)</p>
          <ol className="flex h-44 items-end gap-1.5 sm:gap-2" aria-label="Average mood for each of the last 8 weeks">
            {data.weeks.map((w, i) => (
              <li key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] text-muted">{w.average ?? ""}</span>
                <span
                  className={`grow-y w-full max-w-9 rounded-t-md ${w.average === null ? "bg-surface-2" : moodBg(Math.round(w.average))}`}
                  style={{ height: `${w.average === null ? 4 : (w.average / max) * 100}%` }}
                  title={`Week of ${formatDay(w.start)}: ${w.average ?? "no moods"}`}
                />
                <WeekLabel start={w.start} current={i === data.weeks.length - 1} />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function YearInPixels({ data, year }: { data: MoodOverview; year: number }) {
  const grid = yearInPixels(year, data.year);
  return (
    <section className="card" aria-labelledby="year-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="year-h" className="heading text-[25px]">
          {year} in pixels
        </h2>
        <ul className="flex flex-wrap gap-2.5 text-[11.5px] text-muted">
          {MOODS.map((m) => (
            <li key={m.value} className="flex items-center gap-1">
              <span aria-hidden className={`size-2.5 rounded-sm ${m.bg}`} />
              {m.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-[3px]" aria-label={`Mood for every day of ${year}`}>
          <tbody>
            {grid.map((row, m) => (
              <tr key={MONTHS[m]}>
                <th scope="row" className="pr-2 text-left text-[11px] font-normal text-muted">
                  {MONTHS[m]}
                </th>
                {row.map((cell, d) => (
                  <td key={d} className="p-0">
                    {cell && (
                      <span
                        title={`${formatDay(cell.date)}${cell.mood ? `: ${moodLabel(cell.mood)}` : ""}`}
                        className={`block size-[14px] rounded-[3px] md:size-[18px] ${cell.mood ? moodBg(cell.mood) : "bg-surface-2"}`}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
