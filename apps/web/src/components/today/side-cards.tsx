import Link from "next/link";

import type { ComingItem, TodaySummary } from "@/lib/api";
import { formatDay } from "@/lib/format";

const TONE = {
  coral: "bg-coral",
  amber: "bg-amber",
  green: "bg-green",
  violet: "bg-violet",
  blue: "bg-primary",
} as const;

/** Needs attention (SPEC 3.1): bills, birthdays, plants, reading, revisions, reviews, people. */
export function AttentionCard({ summary }: { summary: TodaySummary | undefined }) {
  const items = summary?.attention ?? [];
  return (
    <section className="card card-lift" aria-labelledby="attention-heading">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 id="attention-heading" className="heading text-[25px]">
          Needs attention
        </h2>
        {items.length > 0 && <span className="chip bg-tint-peach text-danger">{items.length}</span>}
      </div>
      {!summary ? (
        <div className="h-20 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : items.length === 0 ? (
        <p className="py-2 text-sm text-ink-2">All clear. Nothing needs you right now.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={`${item.area}:${item.title}`} className="border-t border-border first:border-t-0">
              <Link href={item.href} className="flex min-h-12 items-center gap-3 py-2">
                <span className={`size-2 shrink-0 rounded-full ${TONE[item.tone]}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{item.title}</span>
                  <span className="block text-xs text-muted">{item.meta}</span>
                </span>
                <span className="text-[11.5px] text-muted">{item.area}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const COMING_DOT: Record<ComingItem["kind"], string> = {
  event: "bg-sky",
  reminder: "bg-sky",
  birthday: "bg-coral",
  anniversary: "bg-coral",
  trip: "bg-green",
  bill: "bg-amber",
};

/** Coming up (SPEC 3.1): the next two weeks of events, birthdays, trips and bills. */
export function ComingUpCard({ summary }: { summary: TodaySummary | undefined }) {
  const items = summary?.coming ?? [];
  return (
    <section className="card card-lift" aria-labelledby="coming-heading">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 id="coming-heading" className="heading text-[25px]">
          Coming up
        </h2>
        <Link href="/calendar" className="text-[13px] font-medium text-primary hover:text-primary-hover">
          Calendar
        </Link>
      </div>
      {!summary ? (
        <div className="h-20 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : items.length === 0 ? (
        <p className="py-2 text-sm text-ink-2">Nothing in the next two weeks.</p>
      ) : (
        <ul>
          {items.slice(0, 6).map((item) => (
            <li key={`${item.kind}:${item.date}:${item.title}`} className="border-t border-border first:border-t-0">
              <Link href={item.href} className="flex min-h-12 items-center gap-3 py-2">
                <span className="w-12 shrink-0 text-center leading-tight">
                  <span className="block text-[11px] uppercase tracking-wide text-muted">{formatDay(item.date).slice(0, 3)}</span>
                  <span className="block font-mono text-[15px] font-medium">{item.date.slice(8)}</span>
                </span>
                <span className={`size-2 shrink-0 rounded-full ${COMING_DOT[item.kind]}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{item.title}</span>
                  <span className="block text-xs text-muted">{item.meta}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Placeholder cards until Habits and the Journal exist (phase 9). */
export function PlaceholderCard({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section className="card card-lift" aria-label={title}>
      <h2 className="heading text-[25px]">{title}</h2>
      <p className="mt-1 text-sm text-ink-2">{children}</p>
      <Link href={href} className="mt-2 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        Open {title.toLowerCase()}
      </Link>
    </section>
  );
}
