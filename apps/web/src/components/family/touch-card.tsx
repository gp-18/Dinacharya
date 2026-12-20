"use client";

import { Plus } from "lucide-react";

import { toast } from "@/components/ui/toast";
import type { Person } from "@/lib/api";
import { useContacted } from "@/lib/api/family";
import type { IsoDate } from "@/lib/format";
import { agoText, rhythmText, touchStatus, type TouchStatus } from "@/lib/family";

import { Avatar } from "./avatar";

const CHIP: Record<TouchStatus, { label: string; className: string }> = {
  today: { label: "Today", className: "bg-tint-sand text-paper-accent" },
  overdue: { label: "Overdue", className: "bg-tint-peach text-danger" },
  ok: { label: "On track", className: "bg-tint-sage text-green-ink" },
};
const RANK: Record<TouchStatus, number> = { overdue: 0, today: 1, ok: 2 };

/** Keep in touch (SPEC 3.13): people with a rhythm, most overdue first. */
export function TouchCard({ people, today, onAdd, onEdit }: { people: Person[]; today: IsoDate; onAdd: () => void; onEdit: (p: Person) => void }) {
  const contacted = useContacted();
  const rows = people
    .map((p) => ({ p, status: touchStatus(p, today) }))
    .filter((r): r is { p: Person; status: TouchStatus } => r.status !== null)
    .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.p.contact_due_on ?? "").localeCompare(b.p.contact_due_on ?? ""));

  return (
    <section id="keep-in-touch" className="card scroll-mt-6" aria-labelledby="touch-h">
      <h2 id="touch-h" className="heading text-[25px]">
        Keep in touch
      </h2>
      {rows.length === 0 && <p className="mt-2 text-sm text-ink-2">Give someone a rhythm (every week, every month) and they show up here when it&apos;s time to call.</p>}
      <ul className="mt-2">
        {rows.map(({ p, status }) => (
          <li key={p.id} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0">
            <button type="button" onClick={() => onEdit(p)} className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] text-left" aria-label={`Edit ${p.name}`}>
              <Avatar person={p} />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium text-ink">{p.name}</span>
                <span className="block truncate text-[12px] text-muted">
                  {rhythmText(p.keep_every_days ?? 0)} · last {agoText(p.last_contact_on, today)}
                </span>
              </span>
            </button>
            <span className={`chip shrink-0 ${CHIP[status].className}`}>{CHIP[status].label}</span>
            {status !== "ok" && (
              <button
                type="button"
                className="btn btn-ghost min-h-11 shrink-0 px-3 text-[12.5px] md:min-h-8"
                onClick={() => contacted.mutate(p.id, { onSuccess: () => toast(`Noted: you spoke to ${p.name}`), onError: (e) => toast(e.message, "error") })}
              >
                Talked today
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost mt-2 w-full" onClick={onAdd}>
        <Plus size={15} aria-hidden /> Add a person
      </button>
    </section>
  );
}
