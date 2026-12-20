"use client";

import { toast } from "@/components/ui/toast";
import type { Insights } from "@/lib/api";
import { useInsights } from "@/lib/api/planning";
import { toSettings, useProfile, useSaveProfile } from "@/lib/api/profile";
import { formatMinutes } from "@/lib/format";
import { adjustedAreas, hourLabel, signedPercent } from "@/lib/progress";

const FIRST_HOUR = 6;

/** Estimate vs actual and best focus hours (SPEC 3.14), over the last 4 weeks. */
export function InsightsCards() {
  const { data, isPending, isError } = useInsights();
  if (isError) return <p className="card text-sm text-danger">Couldn’t load your estimate and focus insights.</p>;
  if (isPending) {
    return (
      <div className="grid gap-[18px] lg:grid-cols-2" aria-hidden>
        <div className="card h-72 animate-pulse" />
        <div className="card h-72 animate-pulse" />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[18px] lg:grid-cols-2">
      <EstimateCard insights={data} />
      <BestHoursCard insights={data} />
    </div>
  );
}

function EstimateCard({ insights }: { insights: Insights }) {
  const { estimates, accuracy, accuracy_before: before } = insights;
  const adjusted = adjustedAreas(estimates);
  return (
    <section className="card" aria-labelledby="est-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="est-h" className="heading text-[25px]">
          Estimate vs actual
        </h2>
        {accuracy !== null && (
          <span className="chip bg-tint-sage text-green-ink">
            {accuracy}% accurate{before !== null && before !== accuracy ? ` · ${accuracy > before ? "up" : "down"} from ${before}%` : ""}
          </span>
        )}
      </div>
      <p className="mt-1 mb-3 text-[12.5px] text-muted">From your time estimates and the Pomodoro timer, last 4 weeks</p>
      {estimates.length ? (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] tracking-wide text-muted uppercase">
              <th className="py-1.5 font-semibold">Area</th>
              <th className="py-1.5 text-right font-semibold">Estimate</th>
              <th className="py-1.5 text-right font-semibold">Actual</th>
              <th className="py-1.5 text-right font-semibold">You take</th>
            </tr>
          </thead>
          <tbody>
            {estimates.map((e) => (
              <tr key={e.area} className="border-t border-border">
                <td className="max-w-0 truncate py-2 pr-2">{e.area}</td>
                <td className="py-2 text-right tabular-nums">{formatMinutes(e.estimate)}</td>
                <td className="py-2 text-right tabular-nums">{formatMinutes(e.actual)}</td>
                <td className={`py-2 text-right font-semibold tabular-nums ${e.diff_percent > 10 ? "text-danger" : e.diff_percent < -10 ? "text-green-ink" : "text-ink-2"}`}>
                  {signedPercent(e.diff_percent)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted">Give to-dos an estimate and run the Pomodoro on them; the comparison shows up here.</p>
      )}
      {adjusted.length > 0 && (
        <p className="mt-3 rounded-[14px] bg-tint-sand px-3.5 py-2.5 text-[13px]">
          <b>Adjusted for you:</b> new estimates now get {adjusted.join(", ")} automatically, so your plans stop overflowing.
        </p>
      )}
    </section>
  );
}

function BestHoursCard({ insights }: { insights: Insights }) {
  const { data: profile } = useProfile();
  const save = useSaveProfile();
  const bars = insights.hours.filter((h) => h.hour >= FIRST_HOUR);
  const max = Math.max(25, ...bars.map((b) => b.minutes));
  const best = insights.best_start_hour;
  const inBest = (hour: number) => best !== null && hour >= best && hour < best + 2;
  const on = profile?.best_hours_on ?? insights.best_hours_on;

  const toggle = () => {
    if (!profile) return;
    save.mutate({ ...toSettings(profile), best_hours_on: !on }, { onError: (error) => toast(error.message, "error") });
  };

  return (
    <section className="card" aria-labelledby="bh-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bh-h" className="heading text-[25px]">
          Your best focus hours
        </h2>
        <span className="text-[12.5px] text-muted">Completed pomodoros by hour, 4 weeks</span>
      </div>
      <ul className="mt-4 flex h-36 items-end gap-1" aria-label="Focus minutes by hour of day">
        {bars.map((b) => (
          <li key={b.hour} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" aria-label={`${hourLabel(b.hour)}: ${formatMinutes(b.minutes)}`}>
            <span
              aria-hidden
              className={`grow-y w-full rounded-t-[5px] ${inBest(b.hour) ? "bg-primary" : "bg-tint-lavender"}`}
              style={{ height: `${Math.max(4, (b.minutes / max) * 100)}%` }}
            />
            <span aria-hidden className={`mt-1 h-3 text-[10px] text-muted ${b.hour % 3 ? "invisible" : ""}`}>
              {hourLabel(b.hour)}
            </span>
          </li>
        ))}
      </ul>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] bg-tint-lavender px-3.5 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink">
            {best === null ? "Not enough sessions yet" : `Hard work goes to ${hourLabel(best)}–${hourLabel((best + 2) % 24)}`}
          </span>
          <span className="block text-xs text-ink-2">Plan my day puts goal work there first</span>
        </span>
        <input type="checkbox" className="size-5 accent-primary" checked={on} disabled={!profile || save.isPending} onChange={toggle} />
      </label>
    </section>
  );
}
