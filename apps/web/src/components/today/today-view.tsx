"use client";

import { GoalsCard } from "@/components/goals/goals-card";
import { TodosCard } from "@/components/todos/todos-card";
import { useProfile } from "@/lib/api/profile";
import { useTodaySummary, useTodayWeather } from "@/lib/api/today";
import { useTodos } from "@/lib/api/todos";
import { minutesOf, nowMinutes } from "@/lib/sky";
import { useNow } from "@/lib/use-now";
import { type CardKey, laptopColumns, shown } from "@/lib/today-layout";
import { useMedia, WIDE } from "@/lib/use-media";
import { useToday } from "@/lib/use-today";
import { useTodayLayout } from "@/lib/use-today-layout";

import { Hero } from "./hero";
import { ManifestCard } from "./manifest-card";
import { NowCard, NowSkeleton } from "./now-card";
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

  const layout = useTodayLayout();
  const wide = useMedia(WIDE);

  const card = (key: CardKey) => {
    switch (key) {
      case "hero":
        return (
          <Hero
            key={key}
            summary={summary}
            now={now && nowMinutes(profile?.timezone, now)}
            name={profile?.display_name?.trim() ?? ""}
            line={line}
            wake={minutesOf(profile?.targets.wake_time ?? "07:00")}
            bed={minutesOf(profile?.targets.bedtime ?? "23:00")}
            weather={weather}
          />
        );
      case "now":
        return today ? <NowCard key={key} today={today} /> : <NowSkeleton key={key} />;
      case "wisdom":
        return (
          <div key={key} className="flex flex-wrap items-stretch gap-[18px]">
            <ShlokaCard today={today} />
            <ThoughtCard summary={summary} />
          </div>
        );
      case "strips":
        return <Strips key={key} summary={summary} />;
      case "tiles":
        return <Tiles key={key} today={today} />;
      case "goals":
        return <GoalsCard key={key} />;
      case "timeline":
        return <Timeline key={key} date={today} />;
      case "todos":
        return <TodosCard key={key} />;
      case "attention":
        return <AttentionCard key={key} summary={summary} />;
      case "coming":
        return <ComingUpCard key={key} summary={summary} />;
      case "pomodoro":
        return today && <PomodoroCard key={key} today={today} />;
      case "habits":
        return today && <HabitsCard key={key} today={today} />;
      case "manifest":
        return <ManifestCard key={key} />;
      case "mood":
        return today && <MoodCard key={key} today={today} />;
    }
  };

  // Phone and tablet: one column in this device's order (Settings → Today).
  if (!wide) return <>{shown(layout).map(card)}</>;
  // Laptop: the top cards, then the two columns, each in this device's order.
  const cols = laptopColumns(layout);
  return (
    <>
      {cols.top.map(card)}
      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-[18px]">{cols.main.map(card)}</div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-[18px]">{cols.side.map(card)}</div>
      </div>
    </>
  );
}
