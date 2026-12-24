"use client";

import {
  ArrowDown,
  ArrowUp,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  type LucideIcon,
  Moon,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react";
import { type CSSProperties, type PointerEvent, useRef, useState } from "react";

import type { TodaySummary, Weather } from "@/lib/api";
import { formatLongDay } from "@/lib/format";
import { arcLift, clock, dayProgress, daylightShort, daylightText, greetingAt, minutesOf, nightProgress, phaseAt, spanText } from "@/lib/sky";
import { prefersReducedMotion } from "@/lib/use-now";

type Props = {
  summary: TodaySummary | undefined;
  /** Minutes since midnight in the profile's timezone; null while prerendering. */
  now: number | null;
  /** The display name, for "Good evening, Parth". */
  name: string;
  line: string;
  /** Wake-up time and bedtime as minutes since midnight: they set the greeting. */
  wake: number;
  bed: number;
  weather: Weather | null | undefined;
};

const GLASS = "rise rounded-[18px] bg-surface/85 px-3 py-2 sm:px-3.5 sm:py-2.5 text-ink shadow-card ring-1 ring-border/60 backdrop-blur-md";
const WEATHER_ICON: Record<Weather["condition"], LucideIcon> = {
  clear: Sun,
  partly_cloudy: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};
const NIGHT_ICON: Partial<Record<Weather["condition"], LucideIcon>> = { clear: Moon, partly_cloudy: CloudMoon };

type Spark = { id: number; x: number; y: number };

/** Today's paper-art landscape (SPEC 3.1): sky, sun and colours follow the real time. */
export function Hero({ summary, now, name, line, wake, bed, weather }: Props) {
  const sunrise = summary?.sun.sunrise ? minutesOf(summary.sun.sunrise) : null;
  const sunset = summary?.sun.sunset ? minutesOf(summary.sun.sunset) : null;
  const phase = now === null ? "day" : phaseAt(now, sunrise, sunset);
  const isNight = phase === "night";
  const progress =
    now !== null && sunrise !== null && sunset !== null
      ? isNight
        ? nightProgress(now, sunrise, sunset)
        : dayProgress(now, sunrise, sunset)
      : 0.6;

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
      className="scene relative h-[300px] overflow-hidden rounded-[26px] shadow-float md:h-[320px]"
    >
      <svg width="100%" height="100%" viewBox="0 0 1200 300" preserveAspectRatio="xMaxYMid slice" aria-hidden className="absolute inset-0">
        <defs>
          <linearGradient id="hero-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sky-top)" />
            <stop offset="1" stopColor="var(--sky-bottom)" />
          </linearGradient>
        </defs>
        <rect width="1200" height="300" fill="url(#hero-sky)" />
        <g fill="var(--scene-star)" style={{ opacity: "var(--scene-stars)" }}>
          {[[120, 40, 1.6], [260, 80, 1.2], [410, 30, 1.8], [560, 70, 1.2], [700, 36, 1.5], [1040, 50, 1.4], [1130, 96, 1.2], [330, 120, 1]].map(([cx, cy, r]) => (
            <circle key={cx} cx={cx} cy={cy} r={r} />
          ))}
        </g>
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
      </svg>

      {/* The sun (or moon) sits between the sky and the hills. Phones get a tight arc in the top-right corner, wider screens the right half: either way it stays clear of the greeting. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-[calc(66%-var(--lift)*48%)] left-[calc(76%+var(--p)*17%)] size-[46px] -translate-x-1/2 -translate-y-1/2 sm:top-[calc(70%-var(--lift)*50%)] sm:left-[calc(56%+var(--p)*38%)] md:size-[68px]"
        style={{ "--p": progress, "--lift": arcLift(progress) } as CSSProperties}
      >
        <span className="scene-glow absolute -inset-[30%] rounded-full opacity-25" style={{ background: "var(--sun)" }} />
        <span className="absolute inset-0 rounded-full" style={{ background: "var(--sun)", boxShadow: "0 -3px 8px color-mix(in srgb, var(--scene-shadow) 18%, transparent)" }} />
      </span>

      <svg width="100%" height="100%" viewBox="0 0 1200 300" preserveAspectRatio="xMaxYMid slice" aria-hidden className="pointer-events-none absolute inset-0">
        <defs>
          <filter id="hero-paper" x="-5%" y="-20%" width="110%" height="140%">
            <feDropShadow dx="0" dy="-3" stdDeviation="4" floodColor="var(--scene-shadow)" floodOpacity=".18" />
          </filter>
        </defs>
        <path d="M0 190 C160 120 300 150 420 170 S700 110 860 150 S1100 130 1200 150 V300 H0Z" fill="var(--hill-1)" filter="url(#hero-paper)" />
        <path d="M0 220 C140 180 260 200 380 214 S620 170 800 200 S1060 186 1200 196 V300 H0Z" fill="var(--hill-2)" filter="url(#hero-paper)" />
        <path d="M0 250 C180 220 340 236 520 244 S860 216 1200 238 V300 H0Z" fill="var(--hill-3)" filter="url(#hero-paper)" />
        <g fill="var(--tree)" filter="url(#hero-paper)">
          <path d="M930 232 l14 -40 l14 40z" />
          <path d="M956 236 l11 -30 l11 30z" />
          <path d="M560 244 l12 -34 l12 34z" />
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

      <div className="pointer-events-none absolute top-5 left-5 max-w-[calc(100%-40px)] md:top-7 md:left-8 md:max-w-[560px]" style={{ color: "var(--scene-ink)", textShadow: "0 1px 14px var(--sky-bottom)" }}>
        <p className="eyebrow min-h-4 opacity-80">
          {summary && `${formatLongDay(summary.date)}${summary.city ? ` · ${summary.city}` : ""}`}
        </p>
        <h1 className="heading mt-2 min-h-[1em] text-[40px] leading-[1.02] md:text-[56px]">
          {now !== null && `${greetingAt(now, wake, bed)}${name ? `, ${name}` : ""}`}
        </h1>
        <p className="mt-2 text-[14.5px] opacity-85">{line}</p>
      </div>

      {now !== null && (
        <div className="absolute right-4 bottom-4 left-4 flex items-stretch gap-2 *:min-w-0 *:flex-1 *:basis-0 sm:*:flex-none sm:*:basis-auto md:right-auto md:bottom-6 md:left-8">
          {weather && <WeatherCard weather={weather} night={isNight} />}
          <DaylightCard now={now} sunrise={sunrise} sunset={sunset} />
        </div>
      )}
    </section>
  );
}

function WeatherCard({ weather, night }: { weather: Weather; night: boolean }) {
  const Icon = (night && NIGHT_ICON[weather.condition]) || WEATHER_ICON[weather.condition];
  return (
    <div className={GLASS}>
      {/* Phone: the number big, high and low on one line under it. */}
      <div className="flex flex-col gap-1 sm:hidden">
        <div className="flex items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-tint-sand text-amber">
            <Icon size={16} strokeWidth={2} aria-label={weather.label} />
          </span>
          <span className="heading text-[26px] leading-none tabular-nums">{weather.now_c}°</span>
        </div>
        <p className="flex items-center gap-2.5 text-[12px] font-semibold tabular-nums">
          <span className="flex items-center gap-0.5">
            <ArrowUp size={12} strokeWidth={2.5} className="text-danger" aria-label="High" />
            {weather.max_c}°
          </span>
          <span className="flex items-center gap-0.5">
            <ArrowDown size={12} strokeWidth={2.5} className="text-blue-ink" aria-label="Low" />
            {weather.min_c}°
          </span>
        </p>
      </div>
      <div className="hidden items-center gap-3 sm:flex">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint-sand text-amber">
          <Icon size={20} strokeWidth={1.8} aria-label={weather.label} />
        </span>
        <div>
          <p className="heading text-[28px] leading-none tabular-nums">{weather.now_c}°</p>
          <p className="mt-0.5 text-[11.5px] text-ink-2">{weather.label}</p>
        </div>
        <dl className="flex flex-col gap-0.5 border-l border-border pl-3 text-[12px] font-semibold tabular-nums">
          <div className="flex items-center gap-1">
            <dt>
              <ArrowUp size={12} strokeWidth={2.5} className="text-danger" aria-label="High" />
            </dt>
            <dd>{weather.max_c}°</dd>
          </div>
          <div className="flex items-center gap-1">
            <dt>
              <ArrowDown size={12} strokeWidth={2.5} className="text-blue-ink" aria-label="Low" />
            </dt>
            <dd>{weather.min_c}°</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/** The time, a little track from sunrise to sunset with the sun on it, and the daylight left. */
function DaylightCard({ now, sunrise, sunset }: { now: number; sunrise: number | null; sunset: number | null }) {
  const progress = sunrise !== null && sunset !== null ? dayProgress(now, sunrise, sunset) : 0;
  const left = sunrise !== null && sunset !== null && now >= sunrise && now < sunset ? `${spanText(sunset - now)} of daylight left` : daylightText(now, sunrise, sunset);
  const short = daylightShort(now, sunrise, sunset);
  const NextIcon = short?.next === "sunrise" ? Sunrise : Sunset;
  return (
    <div className={GLASS}>
      {/* Phone: the clock big, what the sun does next on one line under it. */}
      <div className="flex flex-col gap-1 sm:hidden">
        <p className="heading flex h-7 items-center text-[26px] leading-none tabular-nums">{clock(now)}</p>
        <p className="flex min-w-0 items-center gap-1 text-[12px] font-semibold whitespace-nowrap" title={left}>
          {short && <NextIcon size={13} strokeWidth={2.2} className="shrink-0" aria-hidden />}
          <span className="truncate" aria-hidden>
            {short?.text ?? left}
          </span>
          <span className="sr-only">{left}</span>
        </p>
      </div>
      <div className="hidden min-w-0 items-center gap-3 sm:flex">
        <p className="heading text-[28px] leading-none tabular-nums">{clock(now)}</p>
        <div className="min-w-0">
          <div
            role="img"
            aria-label={`${Math.round(progress * 100)}% of daylight gone`}
            className="relative h-2 w-40 rounded-full"
            style={{ background: "var(--scene-dial-track)" }}
          >
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${progress * 100}%`, background: "var(--scene-dial)" }} />
            <span
              className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] bg-surface"
              style={{ left: `${progress * 100}%`, borderColor: "var(--scene-dial)" }}
            />
          </div>
          <p className="mt-1 flex justify-between gap-3 text-[10.5px] text-ink-2">
            <span className="flex items-center gap-1">
              <Sunrise size={12} aria-hidden /> {sunrise !== null ? clock(sunrise) : "—"}
            </span>
            <span className="flex items-center gap-1">
              {sunset !== null ? clock(sunset) : "—"} <Sunset size={12} aria-hidden />
            </span>
          </p>
          <p className="mt-0.5 text-[11.5px] leading-tight font-semibold">{left}</p>
        </div>
      </div>
    </div>
  );
}
