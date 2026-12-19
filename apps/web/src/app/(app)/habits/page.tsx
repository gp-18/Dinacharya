import type { Metadata } from "next";

import { HabitsView } from "@/components/habits/habits-view";

export const metadata: Metadata = { title: "Habits" };

/** Habits (SPEC 3.8). */
export default function HabitsPage() {
  return <HabitsView />;
}
