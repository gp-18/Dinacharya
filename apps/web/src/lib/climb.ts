/** "The climb": where a goal's flag sits on the mountain trail, by progress. */

export type Point = { x: number; y: number };

/** The dashed trail from the foot (0%) to the summit (100%), in the 760 x 330 scene. */
export const TRAIL: Point[] = [
  { x: 90, y: 318 },
  { x: 200, y: 282 },
  { x: 290, y: 236 },
  { x: 360, y: 198 },
  { x: 430, y: 156 },
  { x: 470, y: 120 },
  { x: 520, y: 74 },
  { x: 560, y: 40 },
];

const segments = TRAIL.slice(1).map((p, i) => Math.hypot(p.x - TRAIL[i].x, p.y - TRAIL[i].y));
const total = segments.reduce((a, b) => a + b, 0);

export function trailPoint(percent: number): Point {
  let left = (Math.min(100, Math.max(0, percent)) / 100) * total;
  for (let i = 0; i < segments.length; i++) {
    if (left <= segments[i] || i === segments.length - 1) {
      const t = segments[i] ? Math.min(1, left / segments[i]) : 0;
      return { x: TRAIL[i].x + (TRAIL[i + 1].x - TRAIL[i].x) * t, y: TRAIL[i].y + (TRAIL[i + 1].y - TRAIL[i].y) * t };
    }
    left -= segments[i];
  }
  return TRAIL[TRAIL.length - 1];
}

export type Flag = { id: string; label: string; at: Point; labelAt: Point; side: "left" | "right" };

const LABEL_W = 192; // the longest label
const LABEL_GAP = 28;

/**
 * Flags up the trail, labels alternating sides (all on the right near the foot,
 * where the left has no room). A label that would sit on the one below it on its
 * side moves up until it is clear, so it never leaves the picture.
 */
export function placeFlags(goals: { id: string; label: string; percent: number }[]): Flag[] {
  const lastY = { left: Infinity, right: Infinity };
  return [...goals]
    .sort((a, b) => a.percent - b.percent)
    .map((g, i) => {
      const at = trailPoint(g.percent);
      const side = i % 2 === 0 && at.x >= LABEL_W + 14 ? "left" : "right";
      const y = Math.max(4, Math.min(at.y - 28, lastY[side] - LABEL_GAP));
      lastY[side] = y;
      const x = side === "left" ? Math.max(4, at.x - LABEL_W - 14) : Math.min(760 - LABEL_W - 4, at.x + 26);
      return { id: g.id, label: g.label, at, labelAt: { x, y }, side };
    });
}
