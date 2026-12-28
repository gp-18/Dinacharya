/** Today's cards: their order and which are hidden, saved per device (Settings → Today). */

export type CardKey =
  | "now"
  | "hero"
  | "wisdom"
  | "strips"
  | "tiles"
  | "goals"
  | "timeline"
  | "todos"
  | "attention"
  | "coming"
  | "pomodoro"
  | "habits"
  | "manifest"
  | "mood";

/** Where a card sits on a laptop: full width at the top, the wide column, or the side column. */
export type Column = "top" | "main" | "side";

export const CARDS: { key: CardKey; label: string; column: Column }[] = [
  { key: "now", label: "Now (next up, top three, start focus)", column: "top" },
  { key: "hero", label: "Greeting, weather and time", column: "top" },
  { key: "todos", label: "Today’s to-dos", column: "main" },
  { key: "habits", label: "Habits", column: "side" },
  { key: "pomodoro", label: "Pomodoro", column: "side" },
  { key: "timeline", label: "Your day (timeline)", column: "main" },
  { key: "manifest", label: "3-6-9", column: "side" },
  { key: "attention", label: "Needs attention", column: "side" },
  { key: "goals", label: "Goals", column: "main" },
  { key: "tiles", label: "Tiles (water, steps, money…)", column: "top" },
  { key: "strips", label: "Plan my day and countdown strips", column: "top" },
  { key: "wisdom", label: "Shloka and thought of the day", column: "top" },
  { key: "coming", label: "Coming up", column: "side" },
  { key: "mood", label: "Mood", column: "side" },
];

export const DEFAULT_ORDER: CardKey[] = CARDS.map((c) => c.key);
// On a laptop the original layout leads; the phone order is the list above.
export const LAPTOP_TOP: CardKey[] = ["hero", "now", "wisdom", "strips", "tiles"];

export type Layout = { order: CardKey[]; hidden: CardKey[] };
export const DEFAULT_LAYOUT: Layout = { order: DEFAULT_ORDER, hidden: [] };
export const LAYOUT_KEY = "dina.today-layout";

const known = new Set<string>(DEFAULT_ORDER);

/** A saved layout made safe: unknown keys dropped, new cards added where they belong. */
export function normalize(raw: unknown): Layout {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Layout, unknown>>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is CardKey => typeof k === "string" && known.has(k)) : []);
  const order = [...new Set(list(value.order))];
  for (const key of DEFAULT_ORDER) {
    if (!order.includes(key)) order.splice(Math.min(DEFAULT_ORDER.indexOf(key), order.length), 0, key);
  }
  return { order, hidden: [...new Set(list(value.hidden))] };
}

export function move(order: readonly CardKey[], key: CardKey, by: -1 | 1): CardKey[] {
  const i = order.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const out = [...order];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export const shown = (layout: Layout) => layout.order.filter((k) => !layout.hidden.includes(k));

/** Laptop: top cards (original order first), then the two columns, each in the user's order. */
export function laptopColumns(layout: Layout): Record<Column, CardKey[]> {
  const visible = shown(layout);
  const column = (k: CardKey) => CARDS.find((c) => c.key === k)!.column;
  const top = visible.filter((k) => column(k) === "top").sort((a, b) => rank(a) - rank(b));
  return { top, main: visible.filter((k) => column(k) === "main"), side: visible.filter((k) => column(k) === "side") };
}

const rank = (k: CardKey) => {
  const i = LAPTOP_TOP.indexOf(k);
  return i < 0 ? LAPTOP_TOP.length : i;
};
