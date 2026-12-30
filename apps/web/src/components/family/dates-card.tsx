"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { EventDialog } from "@/components/calendar/event-dialog";
import { useFamilyDates } from "@/lib/api/family";
import { addDays, daysBetween, type IsoDate, parseDate } from "@/lib/format";
import { dueText } from "@/lib/family";

const MONTH = (iso: IsoDate) => parseDate(iso).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" }).toUpperCase();
const DAY = (iso: IsoDate) => parseDate(iso).getUTCDate();

/** Birthdays and anniversaries in the next year: they repeat yearly and show on the calendar. */
export function DatesCard({ today }: { today: IsoDate }) {
  const dates = useFamilyDates(today, addDays(today, 365));
  const [adding, setAdding] = useState(false);
  const rows = dates.data ?? [];

  return (
    <section className="card" aria-labelledby="dates-h">
      <h2 id="dates-h" className="heading text-[25px]">
        Birthdays and anniversaries
      </h2>
      {dates.isPending ? (
        <div className="mt-3 h-40 animate-pulse rounded-[16px] bg-surface-2" aria-busy />
      ) : rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">Add birthdays and anniversaries once; they come back every year with a reminder.</p>
      ) : (
        <ul className="mt-2">
          {rows.slice(0, 8).map((r) => {
            const days = daysBetween(today, r.date);
            return (
              <li key={`${r.id}-${r.date}`} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0">
                <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-tint-peach text-danger">
                  <span className="text-center leading-none">
                    <span className="block text-[11px] leading-tight font-semibold">{MONTH(r.date)}</span>
                    <span className="heading block text-[18px]">{DAY(r.date)}</span>
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-ink">{r.title}</p>
                  <p className="truncate text-[12px] text-muted">
                    {r.kind === "anniversary" ? "Anniversary" : "Birthday"}
                    {r.years ? ` · ${r.kind === "anniversary" ? `${r.years} years` : `turns ${r.years}`}` : ""}
                    {r.kind === "birthday" && r.gift_sorted ? " · gift sorted" : ""}
                  </p>
                </div>
                <span className={`chip shrink-0 ${days <= 7 ? "bg-tint-peach text-danger" : ""}`}>{dueText(days)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setAdding(true)}>
        <Plus size={15} aria-hidden /> Add birthday or anniversary
      </button>
      <EventDialog editing={adding ? { event: null, date: today, kind: "birthday" } : null} onClose={() => setAdding(false)} />
    </section>
  );
}
