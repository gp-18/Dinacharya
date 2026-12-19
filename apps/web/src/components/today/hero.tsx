"use client";

import { type PointerEvent, useRef, useState } from "react";

import type { TodaySummary } from "@/lib/api";
import { formatLongDay } from "@/lib/format";
import { clock, dayProgress, daylightText, dialPoint, minutesOf, nightProgress, phaseAt, skyPosition } from "@/lib/sky";
import { prefersReducedMotion } from "@/lib/use-now";

type Props = {
  summary: TodaySummary | undefined;
  /** Minutes since midnight in the profile's timezone; null while prerendering. */
  now: number | null;
  /** The display name, for "Good evening, Parth". */
  name: string;
  line: string;
};

const GREETING_BY_PHASE = { sunrise: "Good morning", day: "Good afternoon", sunset: "Good evening", night: "Good night" };

type Spark = { id: number; x: number; y: number };

/** Today's paper-art landscape (SPEC 3.1): sky, sun and colours follow the real time. */
export function Hero({ summary, now, name, line }: Props) {
  const sunrise = summary?.sun.sunrise ? minutesOf(summary.sun.sunrise) : null;
  const sunset = summary?.sun.sunset ? minutesOf(summary.sun.sunset) : null;
  const phase = now === null ? "day" : phaseAt(now, sunrise, sunset);
  const isNight = phase === "night";
  const body =
    now !== null && sunrise !== null && sunset !== null
      ? skyPosition(isNight ? nightProgress(now, sunrise, sunset) : dayProgress(now, sunrise, sunset))
      : skyPosition(0.6);

  const [hop, setHop] = useState(0);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const lastSpark = useRef(0);
  const nextId = useRef(0);

  const sparkle = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse" || prefersReducedMotion()) return;
    const t = performance.now();
    if (t - lastSpark.current < 45) return;
    lastSpark.current = t;
    const rect = e.currentTarget.getBoundingClientRect();
    const spark = { id: nextId.current++, x: e.clientX - rect.left, y: e.clientY - rect.top };
    setSparks((list) => [...list.slice(-14), spark]);
    setTimeout(() => setSparks((list) => list.filter((s) => s.id !== spark.id)), 700);
  };

  return (
    <section
      aria-label="Today’s sky"
      data-phase={phase}
      onPointerMove={sparkle}
      className="scene relative h-[260px] overflow-hidden rounded-[26px] shadow-float md:h-[300px]"
    >
      <svg width="100%" height="100%" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0">
        <defs>
          <linearGradient id="hero-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sky-top)" />
            <stop offset="1" stopColor="var(--sky-bottom)" />
          </linearGradient>
          <filter id="hero-paper" x="-5%" y="-20%" width="110%" height="140%">
            <feDropShadow dx="0" dy="-3" stdDeviation="4" floodColor="var(--scene-shadow)" floodOpacity=".18" />
          </filter>
        </defs>
        <rect width="1200" height="300" fill="url(#hero-sky)" />
        <g fill="var(--scene-star)" style={{ opacity: "var(--scene-stars)" }}>
          {[[120, 40, 1.6], [260, 80, 1.2], [410, 30, 1.8], [560, 70, 1.2], [700, 36, 1.5], [1040, 50, 1.4], [1130, 96, 1.2], [330, 120, 1]].map(([cx, cy, r]) => (
            <circle key={cx} cx={cx} cy={cy} r={r} />
          ))}
        </g>
        <circle cx={body.x} cy={body.y} r="46" fill="var(--sun)" opacity=".25" className="scene-glow" />
        <circle cx={body.x} cy={body.y} r="34" fill="var(--sun)" filter="url(#hero-paper)" />
        {!isNight && (
          <g className="scene-birds" fill="none" stroke="var(--tree)" strokeWidth="2" strokeLinecap="round">
            <path d="M0 60 q6 -6 12 0 q6 -6 12 0" />
            <path d="M30 74 q5 -5 10 0 q5 -5 10 0" />
          </g>
        )}
        <g className="scene-cloud" fill="var(--scene-cloud)" style={{ opacity: "var(--scene-clouds)" }}>
          <ellipse cx="240" cy="78" rx="62" ry="18" />
          <ellipse cx="275" cy="66" rx="34" ry="20" />
          <ellipse cx="640" cy="54" rx="48" ry="14" />
          <ellipse cx="668" cy="45" rx="26" ry="15" />
        </g>
        <path d="M0 190 C160 120 300 150 420 170 S700 110 860 150 S1100 130 1200 150 V300 H0Z" fill="var(--hill-1)" filter="url(#hero-paper)" />
        <path d="M0 220 C140 180 260 200 380 214 S620 170 800 200 S1060 186 1200 196 V300 H0Z" fill="var(--hill-2)" filter="url(#hero-paper)" />
        <path d="M0 250 C180 220 340 236 520 244 S860 216 1200 238 V300 H0Z" fill="var(--hill-3)" filter="url(#hero-paper)" />
        <g fill="var(--tree)" filter="url(#hero-paper)">
          <path d="M930 232 l14 -40 l14 40z" />
          <path d="M956 236 l11 -30 l11 30z" />
          <path d="M180 246 l12 -34 l12 34z" />
        </g>
        <path d="M0 274 C220 258 420 270 640 266 S1000 256 1200 268 V300 H0Z" fill="var(--hill-4)" filter="url(#hero-paper)" />
        <g
          key={hop}
          filter="url(#hero-paper)"
          className={hop ? "scene-hop" : undefined}
          onClick={() => !prefersReducedMotion() && setHop((n) => n + 1)}
          style={{ cursor: "pointer", pointerEvents: "auto" }}
        >
          <rect x="1010" y="218" width="44" height="30" fill="var(--scene-house)" />
          <path d="M1004 220 L1032 196 L1060 220Z" fill="var(--scene-roof)" />
          <rect x="1026" y="232" width="10" height="16" fill="var(--scene-door)" />
        </g>
      </svg>

      {sparks.map((s) => (
        <span key={s.id} className="scene-spark" style={{ left: s.x, top: s.y }} />
      ))}

      <div className="pointer-events-none absolute top-5 left-5 max-w-[calc(100%-40px)] md:top-6 md:left-7 md:max-w-[520px]" style={{ color: "var(--scene-ink)" }}>
        <p className="eyebrow min-h-4 opacity-80">
          {summary && `${formatLongDay(summary.date)}${summary.city ? ` · ${summary.city}` : ""}`}
        </p>
        <h1 className="heading mt-1.5 min-h-[1em] text-[38px] leading-[1.02] md:text-[50px]">
          {now !== null && `${GREETING_BY_PHASE[phase]}${name ? `, ${name}` : ""}`}
        </h1>
        <p className="mt-2 text-[14.5px] opacity-85">{line}</p>
      </div>

      {now !== null && <DayDial now={now} sunrise={sunrise} sunset={sunset} />}
    </section>
  );
}

function DayDial({ now, sunrise, sunset }: { now: number; sunrise: number | null; sunset: number | null }) {
  const progress = sunrise !== null && sunset !== null ? dayProgress(now, sunrise, sunset) : 0;
  const dot = dialPoint(progress);
  const length = Math.PI * 80;
  return (
    <div className="absolute right-4 bottom-4 hidden w-[220px] rounded-[20px] bg-surface/85 px-4 pt-3.5 pb-3 text-ink backdrop-blur-md sm:block md:top-[22px] md:right-[22px] md:bottom-auto">
      <svg width="188" height="98" viewBox="0 0 188 98" role="img" aria-label={`Day dial: ${Math.round(progress * 100)}% of daylight gone`}>
        <path d="M14 92 A80 80 0 0 1 174 92" fill="none" stroke="var(--scene-dial-track)" strokeWidth="10" strokeLinecap="round" />
        <path
          d="M14 92 A80 80 0 0 1 174 92"
          fill="none"
          stroke="var(--scene-dial)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - progress)}
        />
        <circle cx={dot.x} cy={dot.y} r="9" fill="var(--surface)" stroke="var(--scene-dial)" strokeWidth="4" />
        <text x="94" y="80" textAnchor="middle" className="heading" fontSize="30" fill="currentColor">
          {clock(now)}
        </text>
      </svg>
      <div className="flex justify-between text-[11.5px] text-ink-2">
        <span>Sunrise {sunrise !== null ? clock(sunrise) : "—"}</span>
        <span>Sunset {sunset !== null ? clock(sunset) : "—"}</span>
      </div>
      <p className="mt-1 text-center text-[12.5px] font-semibold">{daylightText(now, sunrise, sunset)}</p>
    </div>
  );
}
