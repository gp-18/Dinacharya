"use client";

import { Plus, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useInbox } from "@/lib/api/inbox";
import { useProfile } from "@/lib/api/profile";
import { groupedSections, hrefFor, isActive, type PageSlug } from "@/lib/nav";

import { useCommands } from "./commands";
import { ThemeSwitch } from "./theme-switch";

type Props = {
  /** Small counts beside menu items, e.g. { inbox: "5" }. Filled by later phases. */
  badges?: Partial<Record<PageSlug, string>>;
};

const rowClass =
  "flex h-11 items-center gap-2.5 rounded-[12px] px-3 text-sm transition-colors hover:bg-nav-active hover:text-on-navy";

/** The navy side menu shown from 768px up (SPEC 3.15, mockup Sidebar.html). */
export function Sidebar({ badges: extra = {} }: Props) {
  const pathname = usePathname();
  const { openQuickAdd, openSearch } = useCommands();
  const { data: inbox } = useInbox();
  const badges: Props["badges"] = { ...extra, inbox: inbox?.length ? String(inbox.length) : undefined };
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-navy-border bg-navy px-3.5 py-6 text-nav-ink md:flex"
    >
      <Link href="/today" className="mb-3 rounded-[12px] px-3 pb-2">
        <span className="heading block text-[30px] leading-none text-on-navy">Dinacharya</span>
        <span className="mt-1.5 block text-xs text-nav-muted">Your day on one calm screen</span>
      </Link>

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
                className={`${rowClass} aria-[current=page]:bg-nav-active aria-[current=page]:text-on-navy`}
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

      <div className="min-h-7 flex-1" />

      <CloseTheDayCard />

      <ShortcutButton icon={<Plus size={18} aria-hidden />} label="Quick add" kbd="N" onClick={openQuickAdd} />
      <ShortcutButton icon={<Search size={18} aria-hidden />} label="Search and commands" kbd="⌘K" onClick={openSearch} />

      <Link
        href="/settings"
        aria-current={isActive(pathname, "/settings") ? "page" : undefined}
        className={`${rowClass} mt-1.5 aria-[current=page]:bg-nav-active aria-[current=page]:text-on-navy`}
      >
        <Settings size={18} strokeWidth={1.8} aria-hidden />
        <span className="flex-1">Settings</span>
      </Link>
      <ProfileLink active={isActive(pathname, "/profile")} />

      <div className="mt-3">
        <ThemeSwitch />
      </div>
    </nav>
  );
}

type ShortcutProps = { icon: React.ReactNode; label: string; kbd: string; onClick: () => void };

function ShortcutButton({ icon, label, kbd, onClick }: ShortcutProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-keyshortcuts={kbd === "N" ? "N" : "Control+K Meta+K"}
      className="mt-1.5 flex h-11 items-center gap-2.5 rounded-[12px] border border-nav-border px-3 text-left text-sm text-nav-ink transition-colors hover:bg-nav-active hover:text-on-navy"
    >
      {icon}
      <span className="flex-1">{label}</span>
      <kbd className="rounded-md bg-nav-active px-1.5 py-0.5 text-[11px] font-semibold">{kbd}</kbd>
    </button>
  );
}

/** The signed-in person, linking to their profile. */
function ProfileLink({ active }: { active: boolean }) {
  const { data: profile } = useProfile();
  const name = profile?.display_name || "Your profile";
  const letter = (profile?.display_name.trim()[0] ?? "?").toUpperCase();
  return (
    <Link
      href="/profile"
      aria-current={active ? "page" : undefined}
      className={`${rowClass} aria-[current=page]:bg-nav-active aria-[current=page]:text-on-navy`}
    >
      <span aria-hidden className="grid size-6 place-items-center rounded-full bg-primary text-[11px] font-semibold text-on-primary">
        {letter}
      </span>
      <span className="flex-1 truncate">{name}</span>
    </Link>
  );
}

/** The "Close the day" card (SPEC 3.15, mockup Inbox.html). */
function CloseTheDayCard() {
  return (
    <div className="mb-1.5 rounded-[16px] bg-nav-active px-3 py-3">
      <p className="text-[13px] font-semibold text-on-navy">Close the day</p>
      <p className="mt-1 text-[11.5px] leading-snug text-nav-ink">Move what’s left to tomorrow, log your mood and three good things.</p>
      <Link
        href="/close-day"
        className="mt-2.5 flex min-h-11 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-on-primary hover:bg-primary-hover"
      >
        Review today
      </Link>
    </div>
  );
}
