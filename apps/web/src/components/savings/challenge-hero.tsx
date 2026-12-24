"use client";

import { Bell, Check, Pencil } from "lucide-react";
import { useState } from "react";

import { Confetti } from "@/components/ui/confetti";
import { toast } from "@/components/ui/toast";
import type { SavingsChallenge } from "@/lib/api";
import { useTickWeek } from "@/lib/api/savings";
import { formatDay, type IsoDate } from "@/lib/format";
import { rupees } from "@/lib/money";
import { standing, type Tone, WEEKS } from "@/lib/savings";

import { EditChallengeDialog } from "./challenge-form";

const PILL: Record<Tone, string> = {
  green: "bg-on-navy-green/15 text-on-navy-green",
  amber: "bg-on-navy-amber/15 text-on-navy-amber",
  coral: "bg-on-navy-coral/15 text-on-navy-coral",
  muted: "bg-nav-pill text-nav-ink",
};
const MILESTONE = 13; // a quarter of the year

/** The challenge at a glance: saved so far, where it stands, and one tap to save the next box. */
export function ChallengeHero({ challenge: c, today }: { challenge: SavingsChallenge; today: IsoDate }) {
  const tick = useTickWeek();
  const [editing, setEditing] = useState(false);
  const [burst, setBurst] = useState(0);
  const status = standing(c, today);
  const percent = Math.round((c.saved / c.goal_amount) * 100);
  const next = c.next_week === null ? null : c.weeks[c.next_week - 1];

  const saveNext = () => {
    if (!next) return;
    const count = c.weeks_saved + 1;
    tick.mutate(
      { id: c.id, week: next.week, saved: true, today },
      {
        onSuccess: () => {
          if (count === WEEKS || count % MILESTONE === 0) setBurst((b) => b + 1);
          toast(count === WEEKS ? "All 52 weeks saved. Well done!" : `Week ${next.week} saved · ${rupees(next.amount)}`);
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  };

  return (
    <section
      aria-labelledby="hero-title"
      className="rise relative grid gap-5 overflow-hidden rounded-[22px] bg-navy p-5 text-on-navy ring-1 ring-navy-border ring-inset md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:p-7"
    >
      <Confetti burst={burst} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="hero-title" className="text-[13.5px] font-semibold text-nav-ink">
            {c.title}
          </h2>
          <span className={`chip ${PILL[status.tone]}`}>{status.label}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Rename or delete ${c.title}`}
            className="-my-2 grid size-11 place-items-center rounded-full text-nav-muted hover:bg-nav-active hover:text-on-navy"
          >
            <Pencil size={15} aria-hidden />
          </button>
        </div>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="heading text-[52px] leading-none md:text-[60px]">{rupees(c.saved)}</span>
          <span className="text-sm text-nav-ink">of {rupees(c.goal_amount)}</span>
        </p>
        <div
          role="progressbar"
          aria-label="Saved towards the goal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 overflow-hidden rounded-full bg-nav-pill"
        >
          <div className="grow h-full rounded-full bg-on-navy-green" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-xs text-nav-ink">
          {c.weeks_saved} of {WEEKS} boxes ticked · {percent}% · {formatDay(c.start_date)} to {formatDay(c.end_date)}{" "}
          {c.end_date.slice(0, 4)}
        </p>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-[18px] bg-nav-active p-4 ring-1 ring-nav-border ring-inset">
        {next ? (
          <>
            <div>
              <p className="eyebrow text-nav-muted">{c.current_week ? `Week ${c.current_week} of ${WEEKS}` : "Next box"}</p>
              <p className="mt-1 text-sm text-nav-ink">
                {c.weeks_owed > 1
                  ? `${rupees(c.owed_amount)} to catch up across ${c.weeks_owed} weeks. Start with the smallest:`
                  : c.weeks_owed === 1
                    ? "This week's box is waiting:"
                    : "You're on track. Save ahead with the next box:"}
              </p>
              <p className="heading mt-1 text-[34px] leading-none">{rupees(next.amount)}</p>
            </div>
            <button type="button" className="btn btn-primary w-full" onClick={saveNext} disabled={tick.isPending}>
              <Check size={16} aria-hidden /> Saved · tick week {next.week}
            </button>
          </>
        ) : (
          <div className="flex h-full flex-col items-start justify-center gap-1">
            <p className="heading text-[30px] leading-tight">All 52 boxes ticked</p>
            <p className="text-sm text-nav-ink">{rupees(c.goal_amount)} put away, one week at a time.</p>
          </div>
        )}
        {c.current_week !== null && (
          <p className="flex items-center gap-1.5 text-xs text-nav-muted">
            <Bell size={13} aria-hidden /> Sunday 8 pm reminder if the week’s box is still open
          </p>
        )}
      </div>

      <EditChallengeDialog challenge={c} open={editing} onClose={() => setEditing(false)} />
    </section>
  );
}
