import type { Period } from "@/lib/format";

/** Each goal level's colours, from the tokens (mockups Main.html and Plans.html). */
export const LEVEL_STYLE: Record<Period, { chip: string; fill: string }> = {
  month: { chip: "bg-tint-lavender text-violet-ink", fill: "bg-violet" },
  week: { chip: "bg-tint-sky text-blue-ink", fill: "bg-primary" },
  day: { chip: "bg-tint-sage text-green-ink", fill: "bg-green" },
};
