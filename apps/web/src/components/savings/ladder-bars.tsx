const BARS = 13;

/** A small rising ladder from week 1's amount up to week 52's. Decorative. */
export function LadderBars({ first, last, className = "bg-primary" }: { first: number; last: number; className?: string }) {
  return (
    <div aria-hidden className="flex h-14 items-end gap-[3px]">
      {Array.from({ length: BARS }, (_, i) => {
        const amount = first + ((last - first) * i) / (BARS - 1);
        return (
          <span
            key={i}
            className={`grow-y w-full rounded-t-[3px] ${className}`}
            style={{ height: `${Math.max(12, (amount / last) * 100)}%`, opacity: 0.45 + (0.55 * (i + 1)) / BARS, animationDelay: `${i * 30}ms` }}
          />
        );
      })}
    </div>
  );
}
