"use client";

import type { Goal } from "@/lib/api";
import { placeFlags, TRAIL } from "@/lib/climb";
import { formatMonth, type IsoDate } from "@/lib/format";

/** Flag colours cycle through the accents (tokens, not hex). */
const FLAG_FILLS = [
  "var(--accent-violet)",
  "var(--primary)",
  "var(--accent-amber)",
  "var(--accent-green)",
  "var(--accent-coral)",
  "var(--accent-sky)",
];

const trailPath = `M${TRAIL.map((p) => `${p.x} ${p.y}`).join(" L")}`;

/** "The climb" (SPEC 3.4): each monthly goal is a flag up the mountain, placed by progress. */
export function ClimbCard({ goals, month }: { goals: Goal[]; month: IsoDate }) {
  const monthly = goals.filter((g) => g.period === "month" && g.status !== "dropped");
  const flags = placeFlags(
    monthly.map((g) => ({ id: g.id, label: `${g.title} · ${g.progress.percent}%`, percent: g.progress.percent })),
  );
  const fill = new Map(monthly.map((g, i) => [g.id, FLAG_FILLS[i % FLAG_FILLS.length]]));
  const summary = monthly.length
    ? `Mountain with ${monthly.length} goal flags: ${monthly.map((g) => `${g.title} ${g.progress.percent}%`).join(", ")}`
    : "An empty mountain: no monthly goals yet";

  return (
    <section className="card overflow-hidden p-0" aria-labelledby="climb-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-[18px]">
        <h2 id="climb-heading" className="heading text-[25px]">
          {formatMonth(month).split(" ")[0]}’s climb
        </h2>
        <span className="text-[12.5px] text-muted">Each flag is a monthly goal, placed by progress</span>
      </div>
      <svg viewBox="0 0 760 330" role="img" aria-label={summary} className="climb block w-full">
        <defs>
          <linearGradient id="climb-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--climb-sky-top)" />
            <stop offset="1" stopColor="var(--climb-sky-bottom)" />
          </linearGradient>
          <filter id="climb-shadow" x="-5%" y="-5%" width="110%" height="120%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="var(--climb-pole)" floodOpacity="0.15" />
          </filter>
        </defs>
        <rect width="760" height="330" fill="url(#climb-sky)" />
        <circle cx="660" cy="64" r="26" fill="var(--climb-sun)" />
        <path d="M0 330 L150 170 L250 250 L330 190 L560 36 L700 200 L760 160 V330Z" fill="var(--climb-peak)" filter="url(#climb-shadow)" />
        <path d="M520 64 L560 36 L604 66 L586 74 L568 62 L548 78Z" fill="var(--climb-snow)" />
        <path d="M0 330 L120 250 L260 290 L420 230 L560 280 L760 230 V330Z" fill="var(--climb-hill)" filter="url(#climb-shadow)" />
        <path d="M0 330 L200 300 L420 316 L760 292 V330Z" fill="var(--climb-hill-near)" filter="url(#climb-shadow)" />
        <path d={trailPath} fill="none" stroke="var(--climb-trail)" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" strokeLinejoin="round" />
        {flags.map((f) => {
          const top = f.at.y - 28;
          const text = f.label.length > 26 ? `${f.label.slice(0, 24)}…` : f.label;
          const labelW = text.length * 6.6 + 20;
          const labelX = Math.max(4, f.side === "left" ? f.at.x - labelW - 10 : f.labelAt.x);
          return (
            <g key={f.id} className="text-[12px] font-medium">
              <line x1={f.at.x} y1={f.at.y} x2={f.at.x} y2={top} stroke="var(--climb-pole)" strokeWidth="2" />
              <path d={`M${f.at.x} ${top} l18 6 l-18 6z`} fill={fill.get(f.id)} />
              {/* On a phone the drawing is half size, so the names go in the list below instead. */}
              <g className="max-md:hidden">
              <rect x={labelX} y={f.labelAt.y} width={labelW} height="24" rx="12" fill="var(--climb-label)" />
              <text x={labelX + labelW / 2} y={f.labelAt.y + 16} textAnchor="middle" fill="var(--climb-ink)">
                {text}
              </text>
              </g>
            </g>
          );
        })}
      </svg>
      {monthly.length > 0 && (
        <ul className="flex flex-col gap-1.5 px-5 py-4 text-[13px] text-ink md:hidden" aria-hidden>
          {monthly.map((g) => (
            <li key={g.id} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: fill.get(g.id) }} />
              <span className="min-w-0 flex-1 break-words">{g.title}</span>
              <span className="text-muted tabular-nums">{g.progress.percent}%</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
