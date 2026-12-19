import { ChevronRight, Settings, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { SignOutButton } from "@/components/sign-out-button";
import { hrefFor, SECTIONS } from "@/lib/nav";

export const metadata: Metadata = { title: "More" };

const rows = [
  ...SECTIONS.map(({ slug, label, icon }) => ({ href: hrefFor(slug), label, icon })),
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

/** Phone menu behind the "More" tab: every page plus settings. */
export default function MorePage() {
  return (
    <>
      <PageHeader title="More" />
      <nav aria-label="All pages" className="card p-2">
        <ul>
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
      </nav>
      <SignOutButton />
    </>
  );
}
