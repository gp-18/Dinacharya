import { ChevronRight, Moon, Settings, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { SearchButton } from "@/components/shell/search-button";
import { SignOutButton } from "@/components/sign-out-button";
import { groupedSections, hrefFor } from "@/lib/nav";

export const metadata: Metadata = { title: "More" };

type Row = { href: string; label: string; icon: LucideIcon };

const groups: { title: string; rows: Row[] }[] = [
  ...groupedSections().map(({ group, items }) => ({
    title: group,
    rows: items.map(({ slug, label, icon }) => ({ href: hrefFor(slug), label, icon })),
  })),
  {
    title: "You",
    rows: [
      { href: "/profile", label: "Profile", icon: UserRound },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Phone menu behind the "More" tab: search, Close the day, every page grouped as in the side menu, then settings. */
export default function MorePage() {
  return (
    <>
      <PageHeader title="More" />
      <SearchButton />
      <Link href="/close-day" className="card flex min-h-14 items-center gap-3 px-5 py-3">
        <Moon size={20} strokeWidth={1.8} className="text-primary" aria-hidden />
        <span className="flex-1">
          <span className="block text-[15px] font-medium text-ink">Close the day</span>
          <span className="block text-[12.5px] text-muted">Review it, log your mood</span>
        </span>
        <ChevronRight size={16} className="text-muted" aria-hidden />
      </Link>
      <nav aria-label="All pages" className="flex flex-col gap-4">
        {groups.map(({ title, rows }) => (
          <section key={title} aria-labelledby={`more-${title}`}>
            <h2 id={`more-${title}`} className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
              {title}
            </h2>
            <ul className="card p-2">
              {rows.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-[15px] text-ink hover:bg-surface-2"
                  >
                    <Icon size={19} strokeWidth={1.8} className="text-ink-2" aria-hidden />
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={16} className="text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <SignOutButton />
    </>
  );
}
