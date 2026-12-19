/** A thin bar that grows in from the left. `fill` is a Tailwind bg class from the tokens. */
export function ProgressBar({ percent, fill = "bg-primary", label }: { percent: number; fill?: string; label: string }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-1.5 overflow-hidden rounded-full bg-border"
    >
      <div className={`grow h-full rounded-full ${fill}`} style={{ width: `${value}%` }} />
    </div>
  );
}
