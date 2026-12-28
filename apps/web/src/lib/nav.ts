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
  PartyPopper,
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

/** The headings the side menu and the More page sort pages under. */
export const NAV_GROUPS = ["Plan", "Track", "Grow", "Life"] as const;
export type NavGroup = (typeof NAV_GROUPS)[number];

/** The 16 pages of the side menu, in menu order and grouped (SPEC 3.15). */
export const SECTIONS = [
  { slug: "today", label: "Today", icon: Sun, group: "Plan" },
  { slug: "inbox", label: "Inbox", icon: Inbox, group: "Plan" },
  { slug: "calendar", label: "Calendar", icon: CalendarDays, group: "Plan" },
  { slug: "plans", label: "Plans and goals", icon: Mountain, group: "Plan" },
  { slug: "progress", label: "Progress", icon: ChartColumn, group: "Plan" },
  { slug: "habits", label: "Habits", icon: ListChecks, group: "Track" },
  { slug: "health", label: "Health and self-care", icon: Heart, group: "Track" },
  { slug: "money", label: "Money", icon: Wallet, group: "Track" },
  { slug: "savings", label: "Savings", icon: PiggyBank, group: "Track" },
  { slug: "investments", label: "Investments", icon: TrendingUp, group: "Track" },
  { slug: "prep", label: "Interview prep", icon: GraduationCap, group: "Grow" },
  { slug: "journal", label: "Journal", icon: PenLine, group: "Grow" },
  { slug: "manifest", label: "Manifestation", icon: Sparkles, group: "Grow" },
  { slug: "library", label: "Library", icon: BookOpen, group: "Grow" },
  { slug: "notes", label: "Notes", icon: FileText, group: "Life" },
  { slug: "family", label: "Family", icon: House, group: "Life" },
] as const satisfies readonly (NavItem & { group: NavGroup })[];

type Section = (typeof SECTIONS)[number];

/** The side-menu pages under each heading, headings in order. */
export function groupedSections(): { group: NavGroup; items: Section[] }[] {
  return NAV_GROUPS.map((group) => ({ group, items: SECTIONS.filter((s) => s.group === group) }));
}

/** Routes outside the side menu. */
export const EXTRA_PAGES = [
  { slug: "focus", label: "Focus", icon: Timer },
  { slug: "plan-day", label: "Plan my day", icon: Sunrise },
  { slug: "week-plan", label: "Weekly planning", icon: CalendarCheck },
  { slug: "close-day", label: "Close the day", icon: Moon },
  { slug: "review", label: "Year in review", icon: PartyPopper },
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
