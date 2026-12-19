/** Pure maths for the "Your day" timeline. Times are minutes since midnight. */

export const SNAP = 15;
export const MIN_LENGTH = 15;

export type Span = { start: number; end: number };

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The hours to draw: 7 am to 10 pm, widened to fit every block. */
export function visibleHours(spans: Span[], from = 7, to = 22): [number, number] {
  const first = Math.min(from, ...spans.map((s) => Math.floor(s.start / 60)));
  const last = Math.max(to, ...spans.map((s) => Math.ceil(s.end / 60)));
  return [first, Math.min(24, last)];
}

/** A span moved by `delta` minutes (snapped), kept inside the day. */
export function moveSpan(span: Span, delta: number): Span {
  const snapped = Math.round(delta / SNAP) * SNAP;
  const length = span.end - span.start;
  const start = Math.max(0, Math.min(1440 - length, span.start + snapped));
  return { start, end: start + length };
}

/** A span whose end moved by `delta` minutes (snapped), at least MIN_LENGTH long. */
export function resizeSpan(span: Span, delta: number): Span {
  const snapped = Math.round(delta / SNAP) * SNAP;
  return { start: span.start, end: Math.max(span.start + MIN_LENGTH, Math.min(1440, span.end + snapped)) };
}

/** Busy minutes in each hour from `from` to `to` (for the bars above the timeline). */
export function busyByHour(spans: Span[], from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => {
    const hourStart = (from + i) * 60;
    const covered = new Set<number>();
    for (const s of spans) {
      for (let m = Math.max(s.start, hourStart); m < Math.min(s.end, hourStart + 60); m++) covered.add(m);
    }
    return covered.size;
  });
}

/** Free stretches of at least `min` minutes between `from` and `to` hours. */
export function freeGaps(spans: Span[], from: number, to: number, min = 60): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const gaps: Span[] = [];
  let cursor = from * 60;
  for (const s of sorted) {
    if (s.start - cursor >= min) gaps.push({ start: cursor, end: s.start });
    cursor = Math.max(cursor, s.end);
  }
  if (to * 60 - cursor >= min) gaps.push({ start: cursor, end: to * 60 });
  return gaps;
}

export function plannedMinutes(spans: Span[]): number {
  return spans.reduce((sum, s) => sum + (s.end - s.start), 0);
}
