import type { Metadata } from "next";
import { Suspense } from "react";

import { RoutineView } from "@/components/habits/routine-view";

export const metadata: Metadata = { title: "Routine" };

/** One routine's checklist (SPEC 3.8). Which one comes from ?id=, hence Suspense. */
export default function RoutinePage() {
  return (
    <Suspense fallback={<div className="card mx-auto h-80 w-full max-w-[620px] animate-pulse" aria-hidden />}>
      <RoutineView />
    </Suspense>
  );
}
