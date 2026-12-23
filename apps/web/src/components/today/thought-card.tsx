"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import type { TodaySummary } from "@/lib/api";
import { formatDay } from "@/lib/format";

/** Thought of the day (SPEC 3.1): today's line, and the last few days with dots and arrows. No auto-advance. */
export function ThoughtCard({ summary }: { summary: TodaySummary | undefined }) {
  const [index, setIndex] = useState(0); // 0 = today, higher = earlier
  const thoughts = summary?.thoughts ?? [];
  const current = thoughts[Math.min(index, thoughts.length - 1)];
  // Dots run oldest -> today, left to right.
  const dots = [...thoughts.keys()].reverse();

  return (
    <section
      aria-labelledby="thought-heading"
      className="flex min-w-0 flex-[2_1_320px] flex-col rounded-[22px] bg-navy px-5 py-5 text-on-navy shadow-card ring-1 ring-navy-border ring-inset md:px-6"
    >
      <div className="flex items-center justify-between">
        <h2 id="thought-heading" className="eyebrow text-nav-muted">
          Thought of the day
        </h2>
        {current && <span className="text-xs text-nav-ink">{index === 0 ? "Today" : formatDay(current.date)}</span>}
      </div>
      <div aria-live="polite" className="flex flex-1 flex-col justify-center py-4">
        {current ? (
          <div key={current.date} className="rise">
            <p className="heading text-[26px] leading-tight md:text-[30px]">{current.text}</p>
            <p className="mt-3 text-[13.5px] leading-normal text-nav-ink">{current.note}</p>
          </div>
        ) : (
          <div className="h-24 animate-pulse rounded-[12px] bg-nav-active" aria-hidden />
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {dots.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={i === 0 ? "Today’s thought" : `Thought from ${formatDay(thoughts[i].date)}`}
              aria-current={i === index}
              className="grid h-11 w-5 place-items-center"
            >
              <span className={`block h-2 rounded-full transition-all ${i === index ? "w-[18px] bg-on-navy" : "w-2 bg-nav-pill"}`} />
            </button>
          ))}
          <span className="ml-1 hidden text-[11.5px] text-nav-muted sm:inline">a new one every morning</span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            aria-label="Earlier day’s thought"
            disabled={index >= thoughts.length - 1}
            onClick={() => setIndex((i) => i + 1)}
            className="grid size-11 place-items-center rounded-full border border-nav-pill text-on-navy disabled:opacity-40"
          >
            <ChevronLeft size={16} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Later day’s thought"
            disabled={index === 0}
            onClick={() => setIndex((i) => i - 1)}
            className="grid size-11 place-items-center rounded-full bg-primary text-on-primary disabled:opacity-40"
          >
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}
