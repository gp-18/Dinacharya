"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";

import { ProgressBar } from "@/components/ui/progress-bar";
import { useManifest } from "@/lib/api/manifest";
import { PARTS, TOTAL, writtenCount } from "@/lib/manifest";

/** Today's 3-6-9 at a glance; the writing happens on Manifestation. */
export function ManifestCard() {
  const { data } = useManifest();
  if (!data) return null;
  const day = data.today;
  return (
    <section className="card card-lift" aria-labelledby="today-369-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="today-369-h" className="heading text-[25px]">
          3-6-9
        </h2>
        <span className="text-xs text-muted">
          {data.streak} day{data.streak === 1 ? "" : "s"} in a row
        </span>
      </div>
      <p className="mt-1 truncate text-[14px] text-ink-2" title={day.affirmation}>
        {day.affirmation || "Choose today’s line"}
      </p>
      <div className="mt-3">
        <ProgressBar percent={(day.written / TOTAL) * 100} label="Today’s 3-6-9 progress" />
      </div>
      <ul className="mt-2 flex gap-3 text-[12.5px] text-ink-2">
        {PARTS.map((p) => {
          const n = Math.min(writtenCount(day[p.key]), p.goal);
          return (
            <li key={p.key} className={n >= p.goal ? "font-semibold text-green" : ""}>
              {p.label} {n}/{p.goal}
            </li>
          );
        })}
      </ul>
      <Link href="/manifest" className="btn btn-ghost mt-3 min-h-11">
        <Sparkles size={15} aria-hidden /> {day.complete ? "Done for today ✓" : "Write it"}
      </Link>
    </section>
  );
}
