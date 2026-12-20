import {
  BookOpen,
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
  Mountain,
  PenLine,
  Sun,
  Timer,
  Wallet,
} from "lucide-react";

export type NavItem = {
  slug: string;
  label: string;
  icon: LucideIcon;
  /** One line for the page's empty state until its phase is built. */
  blurb: string;
  /** SPEC section 10 phase that builds the page. */
  phase: number;
};

/** The 13 pages of the side menu, in menu order (SPEC 3.15). */
export const SECTIONS = [
  { slug: "today", label: "Today", icon: Sun, phase: 3, blurb: "Your whole day on one calm screen: shloka, goals, to-dos and time blocks." },
  { slug: "inbox", label: "Inbox", icon: Inbox, phase: 11, blurb: "Everything captured without a date lands here, ready to sort." },
  { slug: "calendar", label: "Calendar", icon: CalendarDays, phase: 4, blurb: "Month, week and day views of goals, events, bills and trips." },
  { slug: "plans", label: "Plans and goals", icon: Mountain, phase: 4, blurb: "Month to week to day goals, with planned vs achieved." },
  { slug: "progress", label: "Progress", icon: ChartColumn, phase: 5, blurb: "What you planned and what you achieved, by day, week and month." },
  { slug: "prep", label: "Interview prep", icon: GraduationCap, phase: 10, blurb: "DSA, system design and spaced revision, counting down to the switch." },
  { slug: "habits", label: "Habits", icon: ListChecks, phase: 9, blurb: "One-tap check-ins, streaks and a 12-week heatmap." },
  { slug: "health", label: "Health and self-care", icon: Heart, phase: 9, blurb: "Water, steps, sleep, workouts and your self-care list." },
  { slug: "money", label: "Money", icon: Wallet, phase: 7, blurb: "Accounts, expenses, income, budgets, bills and savings jars." },
  { slug: "notes", label: "Notes", icon: FileText, phase: 8, blurb: "Nested pages with a block editor, links and full-text search." },
  { slug: "journal", label: "Journal", icon: PenLine, phase: 9, blurb: "Five questions each night, and your mood over time." },
  { slug: "family", label: "Family", icon: House, phase: 10, blurb: "Birthdays, chores, shared lists, people to call and plants." },
  { slug: "library", label: "Library", icon: BookOpen, phase: 10, blurb: "Your current book, reading log and learning heatmap." },
] as const satisfies readonly NavItem[];

/** Routes outside the side menu that still get a placeholder page. */
export const EXTRA_PAGES = [
  { slug: "focus", label: "Focus", icon: Timer, phase: 11, blurb: "Full-screen focus on one task, with a breathing timer ring." },
] as const satisfies readonly NavItem[];

export type PageSlug = (typeof SECTIONS)[number]["slug"] | (typeof EXTRA_PAGES)[number]["slug"];

const PAGES: readonly NavItem[] = [...SECTIONS, ...EXTRA_PAGES];

export function findPage(slug: string): NavItem | undefined {
  return PAGES.find((page) => page.slug === slug);
}

/** Pages with their own route; the rest share the placeholder page. */
export const BUILT_PAGES: ReadonlySet<string> = new Set(["today", "inbox", "plans", "calendar", "progress", "money", "notes", "habits", "health", "journal", "prep", "family", "library"]);

export const placeholderSlugs = PAGES.map((page) => page.slug).filter((slug) => !BUILT_PAGES.has(slug));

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
