import type { Metadata } from "next";
import { Suspense } from "react";

import { CalendarView } from "@/components/calendar/calendar-view";

export const metadata: Metadata = { title: "Calendar" };

/** Calendar (SPEC 3.3). View and date live in the URL (?view=week&date=...), so it reads search params: hence Suspense. */
export default function CalendarPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">Calendar</h1>}>
      <CalendarView />
    </Suspense>
  );
}
