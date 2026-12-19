import type { Metadata } from "next";

import { GoalsCard } from "@/components/goals/goals-card";
import { TodayHeader } from "@/components/today-header";
import { TodosCard } from "@/components/todos/todos-card";

export const metadata: Metadata = { title: "Today" };

/** Today (SPEC 3.1). Phase 2 builds the goals card and the to-do list; the hero, shloka and timeline come in phase 3. */
export default function TodayPage() {
  return (
    <>
      <TodayHeader />
      <GoalsCard />
      <TodosCard />
    </>
  );
}
