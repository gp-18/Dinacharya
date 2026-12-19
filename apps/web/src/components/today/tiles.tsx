import Link from "next/link";

/** Today at a glance (SPEC 3.1). Each tile fills in when its page is built. */
const TILES = [
  { label: "Water", href: "/health", tint: "bg-tint-sky", ink: "text-blue-ink", phase: 9 },
  { label: "Steps", href: "/health", tint: "bg-tint-sage", ink: "text-green-ink", phase: 9 },
  { label: "Reading", href: "/library", tint: "bg-tint-lavender", ink: "text-violet-ink", phase: 10 },
  { label: "Spent today", href: "/money", tint: "bg-tint-sand", ink: "text-paper-accent", phase: 7 },
  { label: "Focus", href: "/focus", tint: "bg-tint-sky", ink: "text-blue-ink", phase: 9 },
  { label: "Next trip", href: "/plans", tint: "bg-tint-peach", ink: "text-danger", phase: 4 },
] as const;

export function Tiles() {
  return (
    <section aria-label="Today at a glance" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {TILES.map((tile) => (
        <Link key={tile.label} href={tile.href} className={`block rounded-[20px] px-4 py-3.5 transition-transform hover:-translate-y-0.5 ${tile.tint}`}>
          <span className={`block text-[12.5px] font-semibold ${tile.ink}`}>{tile.label}</span>
          <span className="heading mt-1 block text-[30px] leading-tight text-ink">–</span>
          <span className="mb-2.5 block text-xs text-ink-2">Phase {tile.phase}</span>
          <span className="block h-1.5 rounded-full bg-surface/70" />
        </Link>
      ))}
    </section>
  );
}
