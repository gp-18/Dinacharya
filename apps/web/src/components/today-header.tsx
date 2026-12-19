"use client";

import { useProfile } from "@/lib/api/profile";
import { formatLongDay, greeting, hourIn } from "@/lib/format";
import { useToday } from "@/lib/use-today";

/** "Good afternoon, Parth" and today's date, in the profile's timezone. */
export function TodayHeader() {
  const { data: profile } = useProfile();
  const today = useToday();
  const name = profile?.display_name?.trim();
  return (
    <header>
      <p className="eyebrow min-h-4 text-muted">
        {today && formatLongDay(today)}
        {today && profile?.city && ` · ${profile.city}`}
      </p>
      <h1 className="heading mt-1 min-h-[1.1em] text-4xl leading-tight md:text-[44px]">
        {today && `${greeting(hourIn(profile?.timezone))}${name ? `, ${name}` : ""}`}
      </h1>
    </header>
  );
}
