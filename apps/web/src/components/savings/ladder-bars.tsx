import { lastWeekAmount } from "@/lib/savings";

const BARS = 13;

/** A small rising ladder: one bar per four weeks, from week 1's amount up to week 52's. Decorative. */
export function LadderBars({ start, goal, className = "bg-primary" }: { start: number; goal: number; className?: string }) {
  const last = Math.max(lastWeekAmount(start, goal), start);
  return (
    <div aria-hidden className="flex h-12 items-end gap-[3px]">
      {Array.from({ length: BARS }, (_, i) => {
        const amount = start + ((last - start) * i) / (BARS - 1);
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
