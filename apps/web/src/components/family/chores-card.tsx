"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { Chore, Person } from "@/lib/api";
import { useAddChore, useDeleteChore, useMarkChore } from "@/lib/api/family";

import { Avatar } from "./avatar";

const fail = (e: Error) => toast(e.message, "error");

/** Whose turn (SPEC 3.13): chores rotate through the household, daily or weekly. */
export function ChoresCard({ chores, people }: { chores: Chore[]; people: Person[] }) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const household = people.filter((p) => p.household);
  const mark = useMarkChore();
  const remove = useDeleteChore();
  const [adding, setAdding] = useState(false);

  return (
    <section className="card" aria-labelledby="chores-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="chores-h" className="heading text-[25px]">
          Whose turn
        </h2>
        <span className="text-[12px] text-muted">Weekly turns change on Sunday</span>
      </div>
      {chores.length === 0 && !adding && (
        <p className="mt-2 text-sm text-ink-2">
          {household.length === 0 ? "Add the people who live at home, then share out the chores." : "No chores yet. Add one and it takes turns."}
        </p>
      )}
      <ul className="mt-2">
        {chores.map((c) => {
          const turn = c.turn_id ? byId.get(c.turn_id) : undefined;
          const next = c.next_id && c.next_id !== c.turn_id ? byId.get(c.next_id) : undefined;
          return (
            <li key={c.id} className="group flex items-center gap-3 border-t border-border py-2 first:border-t-0">
              <Avatar person={turn} />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[13.5px] font-medium ${c.done ? "text-muted line-through" : "text-ink"}`}>{c.title}</p>
                <p className="truncate text-[12px] text-muted">
                  {turn?.name ?? "Nobody"} {c.every === "week" ? "this week" : "today"}
                  {next ? ` · next: ${next.name}` : ""}
                </p>
              </div>
              <button
                type="button"
                aria-pressed={c.done}
                onClick={() => mark.mutate({ id: c.id, done: !c.done }, { onError: fail })}
                className={`btn min-h-11 px-4 text-[13px] md:min-h-9 ${c.done ? "bg-tint-sage text-green-ink" : "btn-ghost"}`}
              >
                {c.done ? "Done ✓" : "Done"}
              </button>
              <button
                type="button"
                aria-label={`Delete ${c.title}`}
                onClick={async () => (await confirm({ title: `Delete “${c.title}”?`, action: "Delete" })) && remove.mutate(c.id, { onError: fail })}
                className="grid size-11 place-items-center rounded-full text-muted opacity-60 hover:text-danger group-hover:opacity-100 md:size-8"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {adding ? (
        <ChoreForm household={household} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setAdding(true)} disabled={household.length === 0}>
          <Plus size={15} aria-hidden /> Add a chore
        </button>
      )}
    </section>
  );
}

function ChoreForm({ household, onDone }: { household: Person[]; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [members, setMembers] = useState<string[]>(household.map((p) => p.id));
  const [every, setEvery] = useState<"week" | "day">("week");
  const add = useAddChore();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ title: title.trim(), member_ids: members, every }, { onSuccess: onDone, onError: fail });
  };
  const toggle = (id: string) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 rounded-[16px] bg-surface-2 p-3">
      <label className="sr-only" htmlFor="chore-title">
        Chore
      </label>
      <input id="chore-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Water the plants" autoFocus data-autofocus />
      <fieldset>
        <legend className="mb-1 text-[12px] font-medium text-ink-2">Takes turns, in this order</legend>
        <div className="flex flex-wrap gap-1.5">
          {household.map((p) => (
            <button key={p.id} type="button" aria-pressed={members.includes(p.id)} onClick={() => toggle(p.id)} className={`chip min-h-11 md:min-h-8 ${members.includes(p.id) ? "bg-ink text-surface" : ""}`}>
              {p.name}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          Turns change
          <Select className="field w-auto" value={every} onChange={(v) => setEvery(v as "week" | "day")}>
            <option value="week">every week</option>
            <option value="day">every day</option>
          </Select>
        </label>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" onClick={onDone}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!title.trim() || members.length === 0 || add.isPending}>
            Add
          </button>
        </div>
      </div>
    </form>
  );
}
