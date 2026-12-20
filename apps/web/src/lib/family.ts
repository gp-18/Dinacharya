import type { FamilyColor, Person } from "@/lib/api";
import { daysBetween, type IsoDate } from "@/lib/format";

/** Avatar colours per person (tokens only). */
export const PERSON_COLORS: Record<FamilyColor, { soft: string; ink: string }> = {
  violet: { soft: "bg-tint-lavender", ink: "text-violet-ink" },
  blue: { soft: "bg-tint-sky", ink: "text-blue-ink" },
  sky: { soft: "bg-tint-sky", ink: "text-blue-ink" },
  green: { soft: "bg-tint-sage", ink: "text-green-ink" },
  amber: { soft: "bg-tint-sand", ink: "text-paper-accent" },
  coral: { soft: "bg-tint-peach", ink: "text-danger" },
};

export const COLOR_ORDER: FamilyColor[] = ["violet", "coral", "green", "amber", "blue", "sky"];

export const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

/** "Today", "Tomorrow", "In 4 days", "1 day late". */
export function dueText(daysUntil: number): string {
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  if (daysUntil > 1) return `In ${daysUntil} days`;
  const late = -daysUntil;
  return `${late} day${late === 1 ? "" : "s"} late`;
}

/** "today", "yesterday", "6 days ago", "never". */
export function agoText(day: IsoDate | null, today: IsoDate): string {
  if (!day) return "never";
  const n = daysBetween(day, today);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  return `${n} days ago`;
}

/** "Every day", "Every week", "Every 2 weeks", "Every month", "Every 10 days". */
export function rhythmText(days: number): string {
  if (days === 1) return "Every day";
  if (days % 30 === 0) return days === 30 ? "Every month" : `Every ${days / 30} months`;
  if (days % 7 === 0) return days === 7 ? "Every week" : `Every ${days / 7} weeks`;
  return `Every ${days} days`;
}

export type TouchStatus = "today" | "overdue" | "ok";

/** Keep-in-touch status; someone never contacted is due today. */
export function touchStatus(person: Pick<Person, "contact_due_on">, today: IsoDate): TouchStatus | null {
  if (!person.contact_due_on) return null;
  const n = daysBetween(today, person.contact_due_on);
  return n < 0 ? "overdue" : n === 0 ? "today" : "ok";
}
