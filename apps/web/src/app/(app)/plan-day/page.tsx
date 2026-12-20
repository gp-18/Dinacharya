import type { Metadata } from "next";

import { PlanDay } from "@/components/planning/plan-day";

export const metadata: Metadata = { title: "Plan my day" };

export default function PlanDayPage() {
  return <PlanDay />;
}
