/** A short buzz on phones that support it, e.g. when ticking something. Off under reduced motion. */
export function buzz(ms = 12): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate(ms);
  } catch {
    // Some browsers throw before the first user gesture; a missed buzz is fine.
  }
}

/** How far (px) a row must be swiped, or how far the page pulled, before it counts. */
export const SWIPE_AT = 88;
export const PULL_AT = 72;

/** Which action a horizontal swipe asks for, if any. */
export function swipeAction(offsetX: number, velocityX: number): "right" | "left" | null {
  if (offsetX > SWIPE_AT || (offsetX > SWIPE_AT / 2 && velocityX > 600)) return "right";
  if (offsetX < -SWIPE_AT || (offsetX < -SWIPE_AT / 2 && velocityX < -600)) return "left";
  return null;
}
