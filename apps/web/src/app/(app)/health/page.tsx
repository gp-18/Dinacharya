import type { Metadata } from "next";

import { HealthView } from "@/components/wellbeing/health-view";

export const metadata: Metadata = { title: "Health and self-care" };

/** Health and self-care (SPEC 3.9). */
export default function HealthPage() {
  return <HealthView />;
}
