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

/** Kept by default: every to-do and anything starred. Inbox items and goal work wait to be ticked. */
export function initialKept(candidates: readonly Candidate[], starred: ReadonlySet<string>): Set<string> {
  return new Set(candidates.filter((c) => c.picked || starred.has(c.key)).map((c) => c.key));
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

const pct = (scale: number) => {
  const p = Math.round((scale - 1) * 100);
  return p > 0 ? `+${p}%` : `−${-p}%`;
};

/** Why the planned time is more (or less) than the estimates: areas you usually misjudge. */
export function scaleNote(candidates: readonly Candidate[], kept: ReadonlySet<string>, starred: ReadonlySet<string>): string | null {
  const areas = new Map<string, number>();
  for (const c of candidates) {
    if ((kept.has(c.key) || starred.has(c.key)) && c.area && Math.round((c.scale - 1) * 100) !== 0) areas.set(c.area, c.scale);
  }
  if (!areas.size) return null;
  const parts = [...areas].map(([area, scale]) => `${pct(scale)} for ${area === "Your own" ? "your own to-dos" : area}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Times include ${list}, from how long these took against your estimates over the last 4 weeks.`;
}
