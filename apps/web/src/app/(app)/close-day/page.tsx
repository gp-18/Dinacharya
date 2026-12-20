import type { Metadata } from "next";

import { CloseDayView } from "@/components/planning/close-day-view";

export const metadata: Metadata = { title: "Close the day" };

export default function CloseDayPage() {
  return <CloseDayView />;
}
