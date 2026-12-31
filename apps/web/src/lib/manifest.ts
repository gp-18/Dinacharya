/** The 3-6-9 practice (SPEC 3.18): today's line written 3 times in the morning, 6 in the
 *  afternoon and 9 in the evening. */

export type Part = "morning" | "afternoon" | "evening";

export const PARTS: { key: Part; label: string; goal: number; when: string }[] = [
  { key: "morning", label: "Morning", goal: 3, when: "Until noon" },
  { key: "afternoon", label: "Afternoon", goal: 6, when: "Noon to 5 pm" },
  { key: "evening", label: "Evening", goal: 9, when: "From 5 pm" },
];

export const TOTAL = 18;

/** Which session it is now, from the local hour. */
export function partAt(hour: number): Part {
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

export const writtenCount = (lines: readonly string[]) => lines.filter((l) => l.trim()).length;

/** `goal` slots: the saved lines in their places, blanks for the rest. */
export function slots(lines: readonly string[], goal: number): string[] {
  return Array.from({ length: goal }, (_, i) => lines[i] ?? "");
}

/** A line matches today's line when it's the same words, ignoring case, spaces and end marks. */
export function matches(line: string, affirmation: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[.!,;:"“”'’]+/g, "").replace(/\s+/g, " ").trim();
  return norm(affirmation) !== "" && norm(line) === norm(affirmation);
}

/** For the API: trailing blanks dropped (it does the same), places kept. */
export function toLines(values: readonly string[]): string[] {
  const out = values.map((v) => v.trim());
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** The list in the order of `ids`; anything not in `ids` (just written elsewhere) comes first. */
export function inOrder<T extends { id: string }>(list: readonly T[], ids: readonly string[]): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return [...list].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
}
