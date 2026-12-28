import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  FileText,
  GraduationCap,
  Heart,
  House,
  Inbox,
  ListChecks,
  type LucideIcon,
  Menu,
  Moon,
  Mountain,
  PenLine,
  PiggyBank,
  Sparkles,
  Sun,
  Sunrise,
  Timer,
  TrendingUp,
  Wallet,
} from "lucide-react";

export type NavItem = {
  slug: string;
  label: string;
  icon: LucideIcon;
};

/** The 16 pages of the side menu, in menu order (SPEC 3.15). */
export const SECTIONS = [
  { slug: "today", label: "Today", icon: Sun },
  { slug: "inbox", label: "Inbox", icon: Inbox },
  { slug: "calendar", label: "Calendar", icon: CalendarDays },
  { slug: "plans", label: "Plans and goals", icon: Mountain },
  { slug: "progress", label: "Progress", icon: ChartColumn },
  { slug: "prep", label: "Interview prep", icon: GraduationCap },
  { slug: "habits", label: "Habits", icon: ListChecks },
  { slug: "health", label: "Health and self-care", icon: Heart },
  { slug: "money", label: "Money", icon: Wallet },
  { slug: "savings", label: "Savings", icon: PiggyBank },
  { slug: "investments", label: "Investments", icon: TrendingUp },
  { slug: "notes", label: "Notes", icon: FileText },
  { slug: "journal", label: "Journal", icon: PenLine },
  { slug: "manifest", label: "Manifestation", icon: Sparkles },
  { slug: "family", label: "Family", icon: House },
  { slug: "library", label: "Library", icon: BookOpen },
] as const satisfies readonly NavItem[];

/** Routes outside the side menu. */
export const EXTRA_PAGES = [
  { slug: "focus", label: "Focus", icon: Timer },
  { slug: "plan-day", label: "Plan my day", icon: Sunrise },
  { slug: "week-plan", label: "Weekly planning", icon: CalendarCheck },
  { slug: "close-day", label: "Close the day", icon: Moon },
] as const satisfies readonly NavItem[];

export type PageSlug = (typeof SECTIONS)[number]["slug"] | (typeof EXTRA_PAGES)[number]["slug"];

const PAGES: readonly NavItem[] = [...SECTIONS, ...EXTRA_PAGES];

export function findPage(slug: string): NavItem | undefined {
  return PAGES.find((page) => page.slug === slug);
}

export const hrefFor = (slug: string) => `/${slug}`;

/** Phone bottom tab bar (SPEC 3.15). */
export const TAB_BAR: readonly { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/today", label: "Today", icon: Sun },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/focus", label: "Focus", icon: Timer },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/more", label: "More", icon: Menu },
];

/** True when `pathname` is `href` or one of its sub-pages. */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
