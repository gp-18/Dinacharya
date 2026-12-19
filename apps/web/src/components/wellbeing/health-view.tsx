"use client";

import { useHealthDay } from "@/lib/api/health";
import { formatLongDay } from "@/lib/format";
import { useToday } from "@/lib/use-today";

import { SelfCareCard, SleepCard, StepsCard, WaterCard, WorkoutCard } from "./health-cards";
import { MealPlan } from "./meal-plan";

/** Health and self-care (SPEC 3.9). */
export function HealthView() {
  const today = useToday();
  const day = useHealthDay(today);
  return (
    <div className="flex flex-col gap-5">
      <header>
        {today && <p className="eyebrow">{formatLongDay(today)}</p>}
        <h1 className="heading text-4xl text-ink md:text-[42px]">Health and self-care</h1>
      </header>
      {!day.data || !today ? (
        <div className="card h-72 animate-pulse" aria-busy />
      ) : (
        <>
          <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
            <WaterCard day={day.data} />
            <StepsCard key={`steps-${day.data.steps}`} day={day.data} />
            <SleepCard key={`sleep-${day.data.sleep_hours}`} day={day.data} />
          </div>
          <div className="grid items-start gap-5 md:grid-cols-2">
            <WorkoutCard day={day.data} />
            <SelfCareCard day={day.data} />
          </div>
          <MealPlan today={today} />
        </>
      )}
    </div>
  );
}
