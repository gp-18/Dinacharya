"use client";

import {
  CheckSquare,
  FileText,
  Inbox,
  IndianRupee,
  Moon,
  Mountain,
  Plus,
  Settings,
  Sparkles,
  Sun,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useId, useMemo, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import type { SearchHit } from "@/lib/api";
import { MIN_SEARCH, useSearch } from "@/lib/api/search";
import { formatDay } from "@/lib/format";
import { planMonth } from "@/lib/goal-tree";
import { EXTRA_PAGES, hrefFor, SECTIONS } from "@/lib/nav";
import { useDebounced } from "@/lib/use-debounced";
import { useTheme } from "@/lib/use-theme";

type Item = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
};

type Props = { open: boolean; onClose: () => void; onQuickAdd: () => void };

/** Ctrl/Cmd+K (SPEC 3.6): jump to a page, run an action or find a goal, to-do, note, money entry or person. */
export function CommandPalette({ open, onClose, onQuickAdd }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title="Search and commands">
      <Palette onClose={onClose} onQuickAdd={onQuickAdd} />
    </Dialog>
  );
}

const HIT_ICON: Record<SearchHit["kind"], LucideIcon> = {
  goal: Mountain,
  todo: CheckSquare,
  inbox: Inbox,
  note: FileText,
  entry: IndianRupee,
  person: Users,
  manifest: Sparkles,
};
const HIT_GROUP: Record<SearchHit["kind"], string> = {
  goal: "Goals",
  todo: "To-dos",
  inbox: "Inbox",
  note: "Notes",
  entry: "Money",
  person: "People",
  manifest: "Manifestation",
};

function hitHref(hit: SearchHit): string {
  if (hit.kind === "goal")
    return hit.date ? `/plans?month=${(hit.date.endsWith("-01") ? hit.date : planMonth(hit.date)).slice(0, 7)}` : "/plans";
  if (hit.kind === "note") return `/notes?page=${hit.id}`;
  if (hit.kind === "entry") return "/money?view=entries";
  if (hit.kind === "person") return "/money";
  if (hit.kind === "manifest") return "/manifest";
  return hit.kind === "inbox" ? "/inbox" : "/today";
}

function Palette({ onClose, onQuickAdd }: Omit<Props, "open">) {
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const search = useSearch(useDebounced(query, 200));

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    const dark =
      theme === "dark" ||
      (theme === "system" && document.documentElement.dataset.theme === "dark");
    const commands: Item[] = [
      ...[...SECTIONS, ...EXTRA_PAGES].map((p) => ({
        id: `page:${p.slug}`,
        group: "Pages",
        label: p.label,
        icon: p.icon,
        run: go(hrefFor(p.slug)),
      })),
      {
        id: "page:settings",
        group: "Pages",
        label: "Settings",
        icon: Settings,
        run: go("/settings"),
      },
      {
        id: "page:profile",
        group: "Pages",
        label: "Profile",
        icon: UserRound,
        run: go("/profile"),
      },
      {
        id: "action:quick-add",
        group: "Actions",
        label: "Quick add",
        hint: "N",
        icon: Plus,
        run: onQuickAdd,
      },
      {
        id: "action:new-goal",
        group: "Actions",
        label: "New goal",
        icon: Mountain,
        run: go("/plans?new=1"),
      },
      {
        id: "action:theme",
        group: "Actions",
        label: dark ? "Switch to light theme" : "Switch to dark theme",
        icon: dark ? Sun : Moon,
        run: () => setTheme(dark ? "light" : "dark"),
      },
    ];
    const q = query.trim().toLowerCase();
    const matching = q
      ? commands.filter((c) => c.label.toLowerCase().includes(q))
      : commands;
    const hits: Item[] =
      q.length >= MIN_SEARCH
        ? (search.data ?? []).map((hit) => ({
            id: `${hit.kind}:${hit.id}`,
            group: HIT_GROUP[hit.kind],
            label: hit.title,
            hint:
              hit.date && (hit.kind === "todo" || hit.kind === "entry")
                ? formatDay(hit.date)
                : (hit.snippet?.replace(/\[\[|\]\]/g, "") ?? undefined),
            icon: HIT_ICON[hit.kind],
            run: go(hitHref(hit)),
          }))
        : [];
    return [...matching, ...hits];
  }, [query, search.data, theme, setTheme, router, onClose, onQuickAdd]);

  const current = Math.min(active, items.length - 1);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + items.length) % Math.max(items.length, 1));
    } else if (e.key === "Enter" && items[current]) {
      e.preventDefault();
      items[current].run();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        className="field"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={
          items[current] ? `${listId}-${current}` : undefined
        }
        aria-label="Search pages, actions, goals, to-dos and Inbox"
        placeholder="Jump to a page or search everything…"
        value={query}
        maxLength={100}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        autoFocus
        data-autofocus
        autoComplete="off"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Results"
        className="-mx-2 max-h-[min(420px,60dvh)] overflow-y-auto"
      >
        {items.map((item, i) => (
          <li key={item.id} role="presentation">
            {(i === 0 || items[i - 1].group !== item.group) && (
              <p
                role="presentation"
                className="eyebrow px-3 pt-3 pb-1 text-muted"
              >
                {item.group}
              </p>
            )}
            <div
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              onClick={item.run}
              onMouseMove={() => i !== current && setActive(i)}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-3 text-sm aria-selected:bg-row-active"
            >
              <item.icon
                size={17}
                strokeWidth={1.8}
                className="shrink-0 text-muted"
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.hint && (
                <span className="max-w-[55%] truncate text-xs text-muted">{item.hint}</span>
              )}
            </div>
          </li>
        ))}
        {items.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-muted">
            {search.isFetching
              ? "Searching…"
              : `Nothing matches “${query.trim()}”.`}
          </li>
        )}
      </ul>
    </div>
  );
}
