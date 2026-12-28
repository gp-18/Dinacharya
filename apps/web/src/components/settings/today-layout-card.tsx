"use client";

import { ArrowDown, ArrowUp } from "lucide-react";

import { CARDS, DEFAULT_LAYOUT, move } from "@/lib/today-layout";
import { saveTodayLayout, useTodayLayout } from "@/lib/use-today-layout";

const label = (key: string) => CARDS.find((c) => c.key === key)?.label ?? key;

/** Settings → Today: order and show/hide Today's cards on this device. */
export function TodayLayoutCard() {
  const layout = useTodayLayout();
  const toggle = (key: (typeof CARDS)[number]["key"], show: boolean) =>
    saveTodayLayout({ ...layout, hidden: show ? layout.hidden.filter((k) => k !== key) : [...layout.hidden, key] });

  return (
    <section className="card md:col-span-2" aria-labelledby="today-layout-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="today-layout-h" className="heading text-[25px]">
          Today on this device
        </h2>
        <button type="button" className="btn btn-ghost min-h-11" onClick={() => saveTodayLayout(DEFAULT_LAYOUT)}>
          Reset
        </button>
      </div>
      <p className="mt-1 text-sm text-ink-2">
        Order and hide Today’s cards. The order is the phone’s; on a laptop the cards keep their two columns in this order.
      </p>
      <ol className="mt-3 flex flex-col">
        {layout.order.map((key, i) => {
          const visible = !layout.hidden.includes(key);
          return (
            <li key={key} className="flex items-center gap-2 border-t border-border py-1">
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                <input type="checkbox" checked={visible} onChange={(e) => toggle(key, e.target.checked)} className="size-5 shrink-0 accent-[var(--primary)]" />
                <span className={`text-sm ${visible ? "text-ink" : "text-muted line-through"}`}>{label(key)}</span>
              </label>
              <button
                type="button"
                className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2 disabled:opacity-30"
                onClick={() => saveTodayLayout({ ...layout, order: move(layout.order, key, -1) })}
                disabled={i === 0}
                aria-label={`Move ${label(key)} up`}
              >
                <ArrowUp size={16} aria-hidden />
              </button>
              <button
                type="button"
                className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2 disabled:opacity-30"
                onClick={() => saveTodayLayout({ ...layout, order: move(layout.order, key, 1) })}
                disabled={i === layout.order.length - 1}
                aria-label={`Move ${label(key)} down`}
              >
                <ArrowDown size={16} aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
