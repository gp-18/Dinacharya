"use client";

import { BookOpen, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useState } from "react";

import type { YearReview } from "@/lib/api";
import { useYearReview } from "@/lib/api/review";
import { formatDay, formatNumber } from "@/lib/format";
import { rupees } from "@/lib/money";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TINTS = ["bg-tint-sky", "bg-tint-lavender", "bg-tint-sage", "bg-tint-sand", "bg-tint-peach", "bg-tint-sky"];

/** Year in review (SPEC 3.5): the year's focus, habits, journal, money, reading and manifestations. */
export function ReviewView() {
  const [year, setYear] = useState<number | null>(null);
  const { data, isPending, isError } = useYearReview(year);
  const shown = data?.year ?? year;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{data && !data.complete ? "So far this year" : "Year in review"}</p>
          <h1 className="heading text-4xl text-ink md:text-[42px]">Your {shown ?? "year"}</h1>
        </div>
        {shown && (
          <div className="flex items-center gap-1">
            <button type="button" className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink disabled:opacity-40" aria-label={`See ${shown - 1}`} onClick={() => setYear(shown - 1)}>
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink disabled:opacity-40"
              aria-label={`See ${shown + 1}`}
              disabled={!data || !data.complete}
              onClick={() => setYear(shown + 1)}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        )}
      </header>

      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load this year. Try reloading.</p>
      ) : isPending ? (
        <div className="grid gap-3 sm:grid-cols-3" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card h-28 animate-pulse" />
          ))}
        </div>
      ) : (
        <Review r={data} />
      )}
    </div>
  );
}

function Review({ r }: { r: YearReview }) {
  const tiles: [string, string, string?][] = [
    [hours(r.focus_minutes), "of focus", r.best_focus_month ? `Most in ${MONTHS[r.best_focus_month - 1]}` : undefined],
    [formatNumber(r.todos_done), r.todos_done === 1 ? "to-do done" : "to-dos done"],
    [formatNumber(r.habit_checkins), "habit check-ins"],
    [formatNumber(r.journal_entries), "journal days", r.average_mood !== null ? `Mood ${r.average_mood} on average` : undefined],
    [formatNumber(r.shlokas_read), "shlokas read"],
    [formatNumber(r.three_six_nine_days), "full 3-6-9 days"],
  ];
  const empty = !r.focus_minutes && !r.todos_done && !r.habit_checkins && !r.journal_entries;
  if (empty) {
    return <p className="card text-sm text-ink-2">Nothing logged in {r.year}. The year’s numbers show up here as you use Dinacharya.</p>;
  }
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(([value, label, note], i) => (
          <li key={label} className={`rounded-[22px] px-4 py-4 ${TINTS[i]}`}>
            <p className="heading text-[34px] leading-none text-ink">{value}</p>
            <p className="mt-1 text-[13px] font-medium text-ink">{label}</p>
            {note && <p className="mt-0.5 text-[12px] text-ink-2">{note}</p>}
          </li>
        ))}
      </ul>

      {r.manifested.length > 0 && (
        <section className="card" aria-labelledby="rv-true">
          <h2 id="rv-true" className="heading flex items-center gap-2 text-[25px]">
            <Sparkles size={20} aria-hidden className="text-violet" /> Came true
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {r.manifested.map((m) => (
              <li key={m.body + m.date} className="rounded-[14px] bg-tint-sage px-3.5 py-2.5 text-[14px] text-ink">
                {m.body} <span className="text-[12px] text-ink-2">· {formatDay(m.date)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <Section id="rv-habits" title="Habits you kept">
          {r.top_habits.length ? (
            <Rows rows={r.top_habits.map((h) => [h.name, `${formatNumber(h.count)} days`])} />
          ) : (
            <Empty>No habit check-ins this year.</Empty>
          )}
        </Section>

        <Section id="rv-days" title="Best days">
          {r.best_days.length ? (
            <ul className="flex flex-col gap-2">
              {r.best_days.map((d) => (
                <li key={d.date} className="text-[14px] text-ink">
                  <span className="text-[12px] text-muted">{formatDay(d.date)} · </span>
                  {d.good}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Days you rate 5 in the journal show up here, with what went well.</Empty>
          )}
        </Section>

        <Section id="rv-money" title="Money">
          <Rows
            rows={[
              ["Spent", rupees(r.spent)],
              ["Earned", rupees(r.earned)],
              ...(r.saved_percent !== null && r.saved_percent > 0 ? [["Saved", `${r.saved_percent}%`] as [string, string]] : []),
              ...r.top_categories.map((c) => [c.name, rupees(c.amount)] as [string, string]),
            ]}
          />
        </Section>

        <Section id="rv-reading" title="Reading">
          <p className="text-[14px] text-ink-2">{formatNumber(r.pages_read)} pages read</p>
          {r.books_finished.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-[14px] text-ink">
              {r.books_finished.map((b) => (
                <li key={b} className="flex items-center gap-2">
                  <BookOpen size={15} aria-hidden className="shrink-0 text-ink-2" />
                  {b}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

function hours(minutes: number): string {
  return minutes >= 60 ? `${formatNumber(Math.floor(minutes / 60))} h` : `${minutes} m`;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id} className="heading mb-3 text-[25px]">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex flex-col">
      {rows.map(([k, v], i) => (
        <div key={k + i} className="flex items-baseline justify-between gap-3 border-t border-border py-2 first:border-t-0">
          <dt className="min-w-0 truncate text-[14px] text-ink-2">{k}</dt>
          <dd className="text-[14px] font-semibold text-ink tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
