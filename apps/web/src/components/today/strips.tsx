import { Sunrise } from "lucide-react";
import Link from "next/link";

import type { TodaySummary } from "@/lib/api";
import { parseDate } from "@/lib/format";

/** "Plan my day" and the job-switch countdown (SPEC 3.1, 3.14). */
export function Strips({ summary }: { summary: TodaySummary | undefined }) {
  const countdown = summary?.countdown;
  return (
    <div className="flex flex-wrap gap-3">
      <div className="flex min-w-0 flex-[1_1_320px] items-center gap-3.5 rounded-[20px] border border-border bg-surface px-4 py-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-tint-sky text-blue-ink">
          <Sunrise size={22} strokeWidth={1.8} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Plan my day · 2 minutes</span>
          <span className="block text-[12.5px] text-muted">Pick your top three and fit them into free time. Arrives in phase 11.</span>
        </span>
      </div>
      <Link
        href="/prep"
        className="flex min-w-0 flex-[1_1_320px] items-center gap-3.5 rounded-[20px] bg-navy px-4 py-3.5 text-white transition-transform hover:-translate-y-0.5"
      >
        <span className="heading min-w-[2ch] shrink-0 text-[38px] leading-none text-amber">{countdown?.days_left ?? "–"}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            days until you start applying
            {countdown &&
              ` · ${parseDate(countdown.target_date).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })}`}
          </span>
          <span className="mt-1 block text-xs text-nav-ink">
            {countdown?.readiness != null ? `Interview readiness ${countdown.readiness}%` : "Set up Interview prep to see your readiness here."}
          </span>
        </span>
      </Link>
    </div>
  );
}
