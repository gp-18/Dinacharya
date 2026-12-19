"use client";

import Link from "next/link";

import type { Trip } from "@/lib/api";
import { useMoneySummary } from "@/lib/api/money";
import { useTrips } from "@/lib/api/plans";
import { daysBetween, formatDay, type IsoDate, monthStart } from "@/lib/format";
import { rupees } from "@/lib/money";

type Tile = { label: string; href: string; tint: string; ink: string; value?: string; note: string; percent?: number };

const PENDING = (label: string, href: string, tint: string, ink: string, phase: number): Tile => ({ label, href, tint, ink, note: `Phase ${phase}` });

/** Today at a glance (SPEC 3.1). Each tile fills in when its page is built. */
export function Tiles({ today }: { today: IsoDate | null }) {
  const { data: money } = useMoneySummary(today ? monthStart(today) : null);
  const { data: trips } = useTrips(today !== null);
  const trip = today ? nextTrip(trips ?? [], today) : null;

  const tiles: Tile[] = [
    PENDING("Water", "/health", "bg-tint-sky", "text-blue-ink", 9),
    PENDING("Steps", "/health", "bg-tint-sage", "text-green-ink", 9),
    PENDING("Reading", "/library", "bg-tint-lavender", "text-violet-ink", 10),
    {
      label: "Spent today",
      href: "/money",
      tint: "bg-tint-sand",
      ink: "text-paper-accent",
      value: money ? rupees(money.today_spent) : undefined,
      note: money?.daily_budget ? `of ${rupees(money.daily_budget)} a day` : "No budget set",
      percent: money?.daily_budget ? (money.today_spent / money.daily_budget) * 100 : undefined,
    },
    PENDING("Focus", "/focus", "bg-tint-sky", "text-blue-ink", 9),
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
