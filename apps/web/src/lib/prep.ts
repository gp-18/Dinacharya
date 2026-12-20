import type { PrepItem, PrepTrack } from "@/lib/api";

/** Each track's label, tile tint, ink and bar fill (tokens only). */
export const TRACKS: Record<PrepTrack, { label: string; short: string; tint: string; ink: string; fill: string }> = {
  dsa: { label: "DSA problems", short: "DSA", tint: "bg-tint-sky", ink: "text-blue-ink", fill: "bg-primary" },
  hld: { label: "System design", short: "System design", tint: "bg-tint-lavender", ink: "text-violet-ink", fill: "bg-violet" },
  core: { label: "Core CS", short: "Core CS", tint: "bg-tint-sage", ink: "text-green-ink", fill: "bg-green" },
  lld: { label: "LLD", short: "LLD", tint: "bg-tint-lavender", ink: "text-violet-ink", fill: "bg-violet" },
  oop: { label: "Python OOP", short: "Python OOP", tint: "bg-tint-sand", ink: "text-paper-accent", fill: "bg-amber" },
};

export type Group = { name: string; items: PrepItem[]; done: number };

/** Items of one track grouped by pattern (or topic group), keeping first-seen order. */
export function groupBy(items: PrepItem[], track: PrepTrack, fallback = "Other"): Group[] {
  const groups = new Map<string, Group>();
  for (const item of items) {
    if (item.track !== track) continue;
    const name = item.pattern || fallback;
    const group = groups.get(name) ?? { name, items: [], done: 0 };
    group.items.push(item);
    if (item.status === "done") group.done += 1;
    groups.set(name, group);
  }
  return [...groups.values()];
}

export const percentOf = (done: number, total: number) => (total ? Math.round((done * 100) / total) : 0);

/** "solved 18 Dec" / "solved today" for a revision row. */
export function solvedText(solved: string | null, today: string, format: (d: string) => string): string {
  if (!solved) return "";
  return solved === today ? "solved today" : `solved ${format(solved)}`;
}

/** Mock scores out of 5: low is coral, middling amber, good green. */
export function scoreTone(score: number): string {
  return score >= 4 ? "bg-tint-sage text-green-ink" : score === 3 ? "bg-tint-sand text-paper-accent" : "bg-tint-peach text-danger";
}
