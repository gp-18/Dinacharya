"use client";

import { ChevronRight, MoonStar, Plus, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { useInbox } from "@/lib/api/inbox";
import { useProfile } from "@/lib/api/profile";
import { groupedSections, hrefFor, isActive, type PageSlug } from "@/lib/nav";

import { useCommands } from "./commands";
import { ThemeSwitch } from "./theme-switch";

type Props = {
  /** Small counts beside menu items, e.g. { inbox: "5" }. Filled by later phases. */
  badges?: Partial<Record<PageSlug, string>>;
};

const actionClass = "flex h-11 items-center rounded-[12px] border border-nav-border transition-colors hover:bg-nav-active hover:text-on-navy";

/** The navy side menu shown from 768px up (SPEC 3.15, mockup Sidebar.html). */
export function Sidebar({ badges: extra = {} }: Props) {
  const pathname = usePathname();
  const { openQuickAdd, openSearch } = useCommands();
  const { data: inbox } = useInbox();
  const badges: Props["badges"] = { ...extra, inbox: inbox?.length ? String(inbox.length) : undefined };
  const list = useRef<HTMLDivElement>(null);
  // On a short window the current page can be below the fold of the list.
  useEffect(() => {
    list.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-navy-border bg-navy text-nav-ink md:flex"
    >
      <div className="shrink-0 px-3.5 pt-6 pb-3">
        <Link href="/today" className="block rounded-[12px] px-3">
          <span className="heading block text-[30px] leading-none text-on-navy">Dinacharya</span>
          <span className="mt-1.5 block text-xs text-nav-muted">Your day on one calm screen</span>
        </Link>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={openQuickAdd} aria-keyshortcuts="N" className={`${actionClass} flex-1 gap-2.5 px-3 text-left text-sm`}>
            <Plus size={18} aria-hidden />
            <span className="flex-1">Quick add</span>
            <kbd className="rounded-md bg-nav-active px-1.5 py-0.5 text-[11px] font-semibold">N</kbd>
          </button>
          <button
            type="button"
            onClick={openSearch}
            aria-keyshortcuts="Control+K Meta+K"
            aria-label="Search and commands"
            title="Search and commands (⌘K)"
            className={`${actionClass} w-11 shrink-0 justify-center`}
          >
            <Search size={18} aria-hidden />
          </button>
        </div>
      </div>

      {/* Only the pages scroll; the top and the footer always keep their full height. */}
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pb-3 [scrollbar-width:thin]">
        {groupedSections().map(({ group, items }) => (
          <div key={group} role="group" aria-labelledby={`nav-${group}`} className="flex flex-col gap-0.5">
            <p id={`nav-${group}`} className="mt-3 mb-0.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-nav-ink uppercase">
              {group}
            </p>
            {items.map(({ slug, label, icon: Icon }) => {
              const href = hrefFor(slug);
              const current = isActive(pathname, href);
              const badge = badges[slug];
              return (
                <Link
                  key={slug}
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className="flex h-11 items-center gap-2.5 rounded-[12px] px-3 text-sm transition-colors hover:bg-nav-active hover:text-on-navy aria-[current=page]:bg-nav-active aria-[current=page]:text-on-navy"
                >
                  <Icon size={18} strokeWidth={1.8} aria-hidden />
                  <span className="flex-1">{label}</span>
                  {badge && (
                    <span className="text-[11px] text-nav-badge">
                      {badge}
                      <span className="sr-only"> items</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex shrink-0 flex-col gap-2.5 border-t border-nav-border px-3.5 pt-3 pb-4">
        <CloseTheDayCard />
        <AccountCard pathname={pathname} />
        <ThemeSwitch />
      </div>
    </nav>
  );
}

/** Who's signed in (opens the profile), with Settings beside it. */
function AccountCard({ pathname }: { pathname: string }) {
  const { data: profile } = useProfile();
  const name = profile?.display_name.trim() || "Your profile";
  const tile = "transition-colors hover:bg-nav-active hover:text-on-navy aria-[current=page]:bg-nav-active aria-[current=page]:text-on-navy";
  return (
    <div className="flex items-center gap-1">
      <Link
        href="/profile"
        aria-current={isActive(pathname, "/profile") ? "page" : undefined}
        className={`flex h-13 min-w-0 flex-1 items-center gap-3 rounded-[14px] px-2 ${tile}`}
      >
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-[14px] font-semibold text-on-primary">
          {profile ? name[0].toUpperCase() : ""}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] leading-tight font-medium text-on-navy">{name}</span>
          <span className="mt-0.5 block text-[11.5px] leading-tight text-nav-ink">{profile && !profile.display_name.trim() ? "Add your name" : "View profile"}</span>
        </span>
      </Link>
      <Link
        href="/settings"
        aria-label="Settings"
        title="Settings"
        aria-current={isActive(pathname, "/settings") ? "page" : undefined}
        className={`grid size-11 shrink-0 place-items-center rounded-[14px] ${tile}`}
      >
        <Settings size={19} strokeWidth={1.8} aria-hidden />
      </Link>
    </div>
  );
}

/** The "Close the day" card (SPEC 3.15): one tap to the evening ritual. */
function CloseTheDayCard() {
  return (
    <Link href="/close-day" className="flex items-center gap-3 rounded-[14px] bg-nav-active px-3 py-2.5 transition-colors hover:text-on-navy">
      <MoonStar size={18} strokeWidth={1.8} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-tight font-semibold text-on-navy">Close the day</span>
        <span className="mt-0.5 block text-[11.5px] leading-tight">Review it, log your mood</span>
      </span>
      <ChevronRight size={16} aria-hidden className="shrink-0" />
    </Link>
  );
}
