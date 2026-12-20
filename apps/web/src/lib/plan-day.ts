import type { Candidate } from "@/lib/api";

import { formatMinutes } from "./format";

/** Up to three items become the day's top three. */
export const MAX_STARS = 3;

/** Star or unstar `key`; a fourth star is refused (the same set comes back). */
export function toggleStar(starred: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(starred);
  if (next.has(key)) next.delete(key);
  else if (next.size < MAX_STARS) next.add(key);
  else return starred;
  return next;
}

/** Kept by default: every to-do and anything starred. Inbox items wait to be ticked. */
export function initialKept(candidates: readonly Candidate[], starred: ReadonlySet<string>): Set<string> {
  return new Set(candidates.filter((c) => c.kind !== "inbox" || starred.has(c.key)).map((c) => c.key));
}

/** Planned load: the kept (and starred) items' estimates plus habits still due. */
export function plannedMinutes(candidates: readonly Candidate[], kept: ReadonlySet<string>, starred: ReadonlySet<string>, habits: number): number {
  return candidates.reduce((sum, c) => (kept.has(c.key) || starred.has(c.key) ? sum + c.minutes : sum), habits);
}

/** The red warning when the plan doesn't fit, or null when it does. */
export function overMessage(planned: number, capacity: number): string | null {
  const over = planned - capacity;
  if (over <= 0) return null;
  const amount = formatMinutes(over);
  return `You’re ${amount} over. Untick about ${amount} of work; unticked to-dos move to tomorrow.`;
}
