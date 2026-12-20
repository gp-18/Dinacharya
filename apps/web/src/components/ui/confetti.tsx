"use client";

import type { CSSProperties } from "react";

const COLOURS = ["var(--primary)", "var(--accent-amber)", "var(--accent-green)", "var(--accent-coral)", "var(--accent-violet)", "var(--accent-sky)"];
const BITS = 48;

/**
 * A one-off confetti burst over its nearest positioned parent. Change `burst`
 * (e.g. a counter) to fire it again; 0 shows nothing. Hidden under reduced motion.
 */
export function Confetti({ burst }: { burst: number }) {
  if (!burst) return null;
  return (
    <div key={burst} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: BITS }, (_, i) => {
        // Spread evenly with a little deterministic jitter (no Math.random in render).
        const jitter = ((i * 37) % 17) - 8;
        const style = {
          left: `${((i + 0.5) / BITS) * 100}%`,
          background: COLOURS[i % COLOURS.length],
          animationDelay: `${(i % 8) * 40}ms`,
          "--dx": `${jitter * 6}px`,
          "--spin": `${(i % 2 ? 1 : -1) * (240 + jitter * 20)}deg`,
        } as CSSProperties;
        return <span key={i} className="confetti-bit" style={style} />;
      })}
    </div>
  );
}
