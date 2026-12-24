"use client";

import { GoalsCard } from "@/components/goals/goals-card";
import { TodosCard } from "@/components/todos/todos-card";
import { useProfile } from "@/lib/api/profile";
import { useTodaySummary, useTodayWeather } from "@/lib/api/today";
import { useTodos } from "@/lib/api/todos";
import { minutesOf, nowMinutes } from "@/lib/sky";
import { useNow } from "@/lib/use-now";
import { useToday } from "@/lib/use-today";

import { Hero } from "./hero";
import { ShlokaCard } from "./shloka-card";
import { PomodoroCard } from "./pomodoro-card";
import { AttentionCard, ComingUpCard } from "./side-cards";
import { Strips } from "./strips";
import { ThoughtCard } from "./thought-card";
import { Tiles } from "./tiles";
import { Timeline } from "./timeline";
import { HabitsCard, MoodCard } from "./wellbeing-cards";

/** Today (SPEC 3.1): the whole day on one calm screen. */
export function TodayView() {
  const today = useToday();
  const now = useNow();
  const { data: profile } = useProfile();
  const { data: summary } = useTodaySummary(today !== null);
  const { data: weather } = useTodayWeather(today !== null);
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
        wake={minutesOf(profile?.targets.wake_time ?? "07:00")}
        bed={minutesOf(profile?.targets.bedtime ?? "23:00")}
        weather={weather}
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
          {today && <PomodoroCard today={today} />}
          {today && <HabitsCard today={today} />}
          {today && <MoodCard today={today} />}
        </div>
      </div>
    </>
  );
}
