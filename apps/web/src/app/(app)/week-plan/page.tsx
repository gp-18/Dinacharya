import type { Metadata } from "next";
import { Suspense } from "react";

import { WeekPlanView } from "@/components/planning/week-plan-view";

export const metadata: Metadata = { title: "Weekly planning" };

/** Sunday weekly planning (SPEC 3.14). The week can come from ?start=, so it reads search params: hence Suspense. */
export default function WeekPlanPage() {
  return (
    <Suspense fallback={<div className="card mx-auto h-96 w-full max-w-[720px] animate-pulse" aria-hidden />}>
      <WeekPlanView />
    </Suspense>
  );
}
