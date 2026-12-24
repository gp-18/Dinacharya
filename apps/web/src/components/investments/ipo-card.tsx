"use client";

import { ArrowRight, Check, ExternalLink, TriangleAlert } from "lucide-react";

import type { IpoApplication } from "@/lib/api";
import { dayRange, quoteAge, shortDay, type Summary, statusLabel } from "@/lib/ipo";
import { rupees } from "@/lib/money";

type Props = {
  ipo: Summary;
  today: string;
  application: IpoApplication | undefined;
  onApply: (ipo: Summary) => void;
};

const STATUS_TONE: Record<string, string> = {
  "Closes today": "bg-tint-sand text-paper-accent",
  Open: "bg-tint-sky text-blue-ink",
  "Allotment today": "bg-tint-lavender text-violet-ink",
  Listed: "bg-tint-sage text-green-ink",
};

const toneOf = (v: number | null) => (v == null || v === 0 ? "text-muted" : v > 0 ? "text-green-ink" : "text-danger");
const signed = (v: number) => (v > 0 ? `+${rupees(v)}` : rupees(v));

/** One IPO: GMP first, then the facts, what one application costs and returns, and the odds. */
export function IpoCard({ ipo, today, application, onApply }: Props) {
  const status = statusLabel(ipo, today);
  const canApply = ipo.stage === "Open" && ipo.lot != null && !application;
  const facts: [string, string][] = [
    ["IPO price", ipo.low === ipo.high ? rupees(ipo.high) : `${rupees(ipo.low)} – ${rupees(ipo.high)}`],
    ["Listing price from GMP", ipo.listingPrice == null ? "—" : rupees(ipo.listingPrice)],
    ["Bidding dates", dayRange(ipo.open, ipo.close)],
    ["Allotment date", ipo.allot ? (ipo.allot === today ? "Today" : shortDay(ipo.allot)) : "Not announced"],
    ["Listing date", ipo.listing ? (ipo.listing === today ? "Today" : shortDay(ipo.listing)) : "Not announced"],
    ["Lot size", ipo.lot ? `${ipo.lot.toLocaleString("en-IN")} shares` : "Not announced"],
    ["Total issue size", ipo.size ? `₹${ipo.size.toLocaleString("en-IN")} crore` : "—"],
  ];

  return (
    <article className="card flex min-w-0 flex-col gap-4" aria-labelledby={`ipo-${ipo.name}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`ipo-${ipo.name}`} className="text-lg leading-snug font-semibold text-ink">
            {ipo.name}
          </h3>
          <p className="text-[13px] text-muted">{[ipo.exchange, ipo.segment].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[status] ?? "bg-surface-2 text-ink-2"}`}>{status}</span>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          {ipo.gmp == null ? (
            <p className="text-[26px] leading-tight font-bold text-muted">Not available</p>
          ) : (
            <p className="flex items-baseline gap-2.5">
              <span className={`text-[40px] leading-none font-bold tracking-tight ${toneOf(ipo.gmp)}`}>{rupees(ipo.gmp)}</span>
              <span className={`text-base font-semibold ${toneOf(ipo.gmp)}`}>
                {(ipo.gmpPercent as number) > 0 ? "+" : ""}
                {(ipo.gmpPercent as number).toFixed(1)}%
              </span>
            </p>
          )}
          <p className="text-[13px] text-ink-2">
            Grey market premium
            {ipo.gmp == null ? " · no site is quoting yet" : ""}
            {ipo.change != null && ipo.change !== 0 && (
              <span className={`font-medium ${toneOf(ipo.change)}`}>
                {" "}
                · {ipo.change > 0 ? "▲" : "▼"} {rupees(Math.abs(ipo.change))} since the last check
              </span>
            )}
          </p>
        </div>
        <Trend history={ipo.history} tone={toneOf(ipo.gmp)} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
        {facts.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-muted">{k}</dt>
            <dd className={`font-medium ${v === "Not announced" || v === "—" ? "text-muted" : "text-ink"}`}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1.5 rounded-[var(--radius-tile)] bg-tint-sky p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Money label="You invest" value={ipo.invest} />
          <ArrowRight size={18} aria-hidden className="text-ink-2" />
          <Money label="You may get" value={ipo.mayGet} />
        </div>
        <p className={`text-[13px] font-medium ${toneOf(ipo.profit)}`}>
          {ipo.profit == null || ipo.listingPrice == null
            ? ipo.shares
              ? "No GMP yet, so no estimate."
              : "Lot size not announced yet."
            : `${ipo.profit >= 0 ? "Profit" : "Loss"} ${rupees(Math.abs(ipo.profit))} if it lists at ${rupees(ipo.listingPrice)}. For ${ipo.segment === "SME" ? "2 lots" : "1 lot"}, ${ipo.shares?.toLocaleString("en-IN")} shares.`}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs text-muted">
          {ipo.stage === "Upcoming" ? "Allotment chance" : `Allotment chance ${ipo.stage === "Open" ? "so far " : ""}(${ipo.segment === "SME" ? "individual, 2 lots" : "retail, 1 lot"})`}
        </p>
        <p className="text-base font-semibold">{ipo.chance ? ipo.chance.text : ipo.stage === "Upcoming" ? "Bidding hasn’t started" : "No figures yet"}</p>
        {ipo.chance && (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full min-w-1 rounded-full bg-primary" style={{ width: `${ipo.chance.share * 100}%` }} />
            </div>
            <p className="text-xs text-ink-2">
              1 in {ipo.chance.oneIn} gets it.{" "}
              {ipo.chance.fromApplications && ipo.sub?.apps && ipo.sub.lots
                ? `${ipo.sub.apps.toLocaleString("en-IN")} applied, ${ipo.sub.lots.toLocaleString("en-IN")} can get it.`
                : `From ${ipo.chance.x}× subscription; no application count yet.`}
            </p>
          </>
        )}
      </div>

      {ipo.expected != null && ["Upcoming", "Open"].includes(ipo.stage) && (
        <p className="flex items-center justify-between gap-2 border-t border-dashed border-border-strong pt-3 text-[13px]">
          <span className="text-ink-2">Expected gain per application</span>
          <span className={`font-semibold ${toneOf(ipo.expected)}`}>≈ {signed(ipo.expected)}</span>
        </p>
      )}

      {ipo.sitesDisagree && (
        <p className="flex items-center gap-2 rounded-[var(--radius-control)] bg-tint-sand px-3 py-2.5 text-[13px] font-semibold text-paper-accent">
          <TriangleAlert size={15} aria-hidden /> Sites disagree: {rupees(ipo.gmpLow as number)} to {rupees(ipo.gmpHigh as number)}
        </p>
      )}

      {ipo.quotes.length > 0 && (
        <details className="text-[13px]">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">See each site</summary>
          <ul className="flex flex-col gap-1.5">
            {ipo.quotes.map((q) => {
              const age = quoteAge(q);
              return (
                <li key={q.source} className="flex justify-between gap-2">
                  <span>
                    {q.source} <b className="font-semibold">{rupees(q.gmp)}</b>
                  </span>
                  <span className={age.old ? "font-medium text-paper-accent" : "text-muted"}>
                    {age.text}
                    {age.old ? " · old" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      <div className="mt-auto flex flex-wrap gap-2">
        {ipo.check && ipo.allot && ipo.allot <= today && (
          <a href={ipo.check} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
            Check your allotment <ExternalLink size={15} aria-hidden />
          </a>
        )}
        {application ? (
          <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-green-ink">
            <Check size={16} aria-hidden /> You applied · {application.lots} {application.lots === 1 ? "lot" : "lots"}
          </span>
        ) : (
          canApply && (
            <button type="button" className="btn btn-ghost" onClick={() => onApply(ipo)}>
              I applied
            </button>
          )
        )}
      </div>
    </article>
  );
}

function Money({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-ink-2">{label}</span>
      <span className="text-lg font-semibold text-ink">{value == null ? "—" : rupees(value)}</span>
    </div>
  );
}

/** The last days' median GMP as a small line. */
function Trend({ history, tone }: { history: Summary["history"]; tone: string }) {
  if (history.length < 2) return null;
  const points = [...history].sort((a, b) => a.date.localeCompare(b.date)).slice(-10);
  const values = points.map((p) => p.gmp);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const span = max - min || 1;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 88 + 2},${32 - ((p.gmp - min) / span) * 28}`).join(" ");
  const label = `GMP over ${points.length} days: ${rupees(values[0])} to ${rupees(values.at(-1) as number)}`;
  return (
    <svg width="92" height="36" viewBox="0 0 92 36" role="img" aria-label={label} className={`shrink-0 ${tone}`}>
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
