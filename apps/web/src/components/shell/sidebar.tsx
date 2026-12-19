"use client";

import { Plus, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { hrefFor, isActive, type PageSlug, SECTIONS } from "@/lib/nav";

import { ThemeSwitch } from "./theme-switch";

type Props = {
  /** Small counts beside menu items, e.g. { inbox: "5" }. Filled by later phases. */
  badges?: Partial<Record<PageSlug, string>>;
};

const rowClass =
  "flex h-11 items-center gap-2.5 rounded-[12px] px-3 text-sm transition-colors hover:bg-nav-active hover:text-white";

/** The navy side menu shown from 768px up (SPEC 3.15, mockup Sidebar.html). */
export function Sidebar({ badges = {} }: Props) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-1 overflow-y-auto bg-navy px-3.5 py-6 text-nav-ink md:flex"
    >
      <Link href="/today" className="mb-3 rounded-[12px] px-3 pb-2">
        <span className="heading block text-[30px] leading-none text-white">Dinacharya</span>
        <span className="mt-1.5 block text-xs text-nav-muted">Your day on one calm screen</span>
      </Link>

      {SECTIONS.map(({ slug, label, icon: Icon }) => {
        const href = hrefFor(slug);
        const current = isActive(pathname, href);
        const badge = badges[slug];
        return (
          <Link
            key={slug}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`${rowClass} aria-[current=page]:bg-nav-active aria-[current=page]:text-white`}
          >
            <Icon size={18} strokeWidth={1.8} aria-hidden />
            <span className="flex-1">{label}</span>
            {badge && (
              <span className="text-[11px] text-nav-badge">
                {badge}
                <span className="sr-only"> waiting</span>
              </span>
            )}
          </Link>
        );
      })}

      <div className="min-h-7 flex-1" />

      {/* Quick add and search arrive in Phase 2; shown now so the menu matches the design. */}
      <ShortcutButton icon={<Plus size={18} aria-hidden />} label="Quick add" kbd="N" />
      <ShortcutButton icon={<Search size={18} aria-hidden />} label="Search and commands" kbd="⌘K" />

      <Link
        href="/settings"
        aria-current={isActive(pathname, "/settings") ? "page" : undefined}
        className={`${rowClass} mt-1.5 aria-[current=page]:bg-nav-active aria-[current=page]:text-white`}
      >
        <Settings size={18} strokeWidth={1.8} aria-hidden />
        <span className="flex-1">Settings</span>
      </Link>

      <div className="mt-3">
        <ThemeSwitch />
      </div>
    </nav>
  );
}

function ShortcutButton({ icon, label, kbd }: { icon: React.ReactNode; label: string; kbd: string }) {
  return (
    <button
      type="button"
      disabled
      title="Coming in Phase 2"
      className="mt-1.5 flex h-11 items-center gap-2.5 rounded-[12px] border border-nav-border px-3 text-left text-sm text-nav-ink disabled:opacity-70"
    >
      {icon}
      <span className="flex-1">{label}</span>
      <kbd className="rounded-md bg-nav-active px-1.5 py-0.5 text-[11px] font-semibold">{kbd}</kbd>
    </button>
  );
}
