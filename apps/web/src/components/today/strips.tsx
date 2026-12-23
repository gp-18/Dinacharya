"use client";

import { Sunrise } from "lucide-react";
import Link from "next/link";

import type { TodaySummary } from "@/lib/api";
import { useDayPlan } from "@/lib/api/planning";
import { useProfile } from "@/lib/api/profile";
import { hourIn, parseDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";

/** "Plan my day" and the job-switch countdown (SPEC 3.1, 3.14). */
export function Strips({ summary }: { summary: TodaySummary | undefined }) {
  const countdown = summary?.countdown;
  return (
    <div className="flex flex-wrap gap-3">
      <PlanStrip />
      <Link
        href="/prep"
        className="flex min-w-0 flex-[1_1_320px] items-center gap-3.5 rounded-[20px] bg-navy px-4 py-3.5 text-on-navy ring-1 ring-navy-border ring-inset transition-transform hover:-translate-y-0.5"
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

/** Links to Plan my day; highlighted as a suggestion each morning until today is planned. */
function PlanStrip() {
  const today = useToday();
  const { data: profile } = useProfile();
  const { data: plan } = useDayPlan(today);
  const planned = !!plan?.planned_at;
  const suggested = today !== null && plan !== undefined && !planned && hourIn(profile?.timezone) < 12;
  return (
    <Link
      href="/plan-day"
      className={`flex min-w-0 flex-[1_1_320px] items-center gap-3.5 rounded-[20px] border px-4 py-3.5 transition-transform hover:-translate-y-0.5 ${suggested ? "border-sky bg-tint-sky" : "border-border bg-surface"}`}
    >
      <span className={`grid size-11 shrink-0 place-items-center rounded-[14px] text-blue-ink ${suggested ? "bg-surface" : "bg-tint-sky"}`}>
        <Sunrise size={22} strokeWidth={1.8} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          {planned ? "Planned · change it" : "Plan my day · 2 minutes"}
          {suggested && <span className="chip bg-primary text-on-primary">Suggested</span>}
        </span>
        <span className="block text-[12.5px] text-muted">
          {planned ? "Your top three and time blocks are set for today." : "Pick your top three and fit them into free time."}
        </span>
      </span>
    </Link>
  );
}
