"use client";

import Link from "next/link";

import type { Trip } from "@/lib/api";
import { useHealthDay } from "@/lib/api/health";
import { useLibraryBoard } from "@/lib/api/library";
import { useMoneySummary } from "@/lib/api/money";
import { useFocusToday } from "@/lib/api/pomodoro";
import { useTrips } from "@/lib/api/plans";
import { daysBetween, formatDay, type IsoDate, monthStart } from "@/lib/format";
import { rupees } from "@/lib/money";

type Tile = { label: string; href: string; tint: string; ink: string; value?: string; note: string; percent?: number };

/** Today at a glance (SPEC 3.1). */
export function Tiles({ today }: { today: IsoDate | null }) {
  const { data: money } = useMoneySummary(today ? monthStart(today) : null);
  const { data: trips } = useTrips(today !== null);
  const trip = today ? nextTrip(trips ?? [], today) : null;
  const { data: health } = useHealthDay(today);
  const focus = useFocusToday(today);
  const { data: library } = useLibraryBoard();

  const tiles: Tile[] = [
    {
      label: "Water",
      href: "/health",
      tint: "bg-tint-sky",
      ink: "text-blue-ink",
      value: health ? `${health.water}/${health.targets.water}` : undefined,
      note: "glasses",
      percent: health?.targets.water ? (health.water / health.targets.water) * 100 : undefined,
    },
    {
      label: "Steps",
      href: "/health",
      tint: "bg-tint-sage",
      ink: "text-green-ink",
      value: health ? health.steps.toLocaleString("en-IN") : undefined,
      note: health ? `of ${health.targets.steps.toLocaleString("en-IN")}` : "",
      percent: health?.targets.steps ? (health.steps / health.targets.steps) * 100 : undefined,
    },
    {
      label: "Reading",
      href: "/library",
      tint: "bg-tint-lavender",
      ink: "text-violet-ink",
      value: library ? `${library.pages_today} p` : undefined,
      note: library ? `of ${library.pages_target} pages` : "",
      percent: library?.pages_target ? (library.pages_today / library.pages_target) * 100 : undefined,
    },
    {
      label: "Spent today",
      href: "/money",
      tint: "bg-tint-sand",
      ink: "text-paper-accent",
      value: money ? rupees(money.today_spent) : undefined,
      note: money?.daily_budget ? `of ${rupees(money.daily_budget)} a day` : "No budget set",
      percent: money?.daily_budget ? (money.today_spent / money.daily_budget) * 100 : undefined,
    },
    {
      label: "Focus",
      href: "/focus",
      tint: "bg-tint-sky",
      ink: "text-blue-ink",
      value: focus.sessions.data ? `${focus.minutes} min` : undefined,
      note: `${focus.count} ${focus.count === 1 ? "session" : "sessions"}`,
    },
    {
      label: "Next trip",
      href: "/plans",
      tint: "bg-tint-peach",
      ink: "text-danger",
      value: trip && today ? tripValue(trip, today) : trips ? "None" : undefined,
      note: trip ? `${trip.title} · ${formatDay(trip.start_date!)}` : "Plan one in Plans",
    },
  ];

  return (
    <section aria-label="Today at a glance" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map((tile) => (
        <Link key={tile.label} href={tile.href} className={`block min-w-0 rounded-[20px] px-4 py-3.5 transition-transform hover:-translate-y-0.5 ${tile.tint}`}>
          <span className={`block text-[12.5px] font-semibold ${tile.ink}`}>{tile.label}</span>
          <span className="heading mt-1 block truncate text-[30px] leading-tight text-ink">{tile.value ?? "–"}</span>
          <span className="mb-2.5 block truncate text-xs text-ink-2">{tile.note}</span>
          <span className="block h-1.5 overflow-hidden rounded-full bg-surface/70">
            {tile.percent !== undefined && (
              <span className={`grow block h-full rounded-full ${tile.percent > 100 ? "bg-danger" : "bg-amber"}`} style={{ width: `${Math.min(100, tile.percent)}%` }} />
            )}
          </span>
        </Link>
      ))}
    </section>
  );
}

function nextTrip(trips: Trip[], today: IsoDate): Trip | null {
  return (
    trips
      .filter((t) => t.start_date && (t.end_date ?? t.start_date) >= today)
      .sort((a, b) => a.start_date!.localeCompare(b.start_date!))[0] ?? null
  );
}

function tripValue(trip: Trip, today: IsoDate): string {
  const days = daysBetween(today, trip.start_date!);
  return days <= 0 ? "On it" : days === 1 ? "1 day" : `${days} days`;
}
