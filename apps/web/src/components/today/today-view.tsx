"use client";

import { GoalsCard } from "@/components/goals/goals-card";
import { TodosCard } from "@/components/todos/todos-card";
import { useProfile } from "@/lib/api/profile";
import { useTodaySummary } from "@/lib/api/today";
import { useTodos } from "@/lib/api/todos";
import { nowMinutes } from "@/lib/sky";
import { useNow } from "@/lib/use-now";
import { useToday } from "@/lib/use-today";

import { Hero } from "./hero";
import { ShlokaCard } from "./shloka-card";
import { AttentionCard, ComingUpCard, PlaceholderCard } from "./side-cards";
import { Strips } from "./strips";
import { ThoughtCard } from "./thought-card";
import { Tiles } from "./tiles";
import { Timeline } from "./timeline";

/** Today (SPEC 3.1): the whole day on one calm screen. */
export function TodayView() {
  const today = useToday();
  const now = useNow();
  const { data: profile } = useProfile();
  const { data: summary } = useTodaySummary(today !== null);
  const { data: todos } = useTodos(today);

  const items = todos?.items ?? [];
  const done = items.filter((t) => t.done).length;
  const line = todos ? `${done} of ${items.length} done${summary ? ` · ${summary.countdown.days_left} days until applying` : ""}` : "";

  return (
    <>
      <Hero
        summary={summary}
        now={now && nowMinutes(profile?.timezone, now)}
        name={profile?.display_name?.trim() ?? ""}
        line={line}
      />
      <div className="flex flex-wrap items-stretch gap-[18px]">
        <ShlokaCard today={today} />
        <ThoughtCard summary={summary} />
      </div>
      <Strips summary={summary} />
      <Tiles today={today} />
      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-[18px]">
          <GoalsCard />
          <Timeline date={today} />
          <TodosCard />
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-[18px]">
          <AttentionCard summary={summary} />
          <ComingUpCard summary={summary} />
          <PlaceholderCard title="Habits" href="/habits">
            Streaks and one-tap check-ins arrive in phase 9. Marking today’s shloka read will tick “Read today’s shloka”.
          </PlaceholderCard>
          <PlaceholderCard title="Mood this week" href="/journal">
            Pick how today is going and see the week at a glance, with the Journal in phase 9.
          </PlaceholderCard>
        </div>
      </div>
    </>
  );
}
