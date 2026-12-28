"use client";

import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { confirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import type { SharedList } from "@/lib/api";
import { useAddList, useAddListItem, useClearDone, useDeleteList, useDeleteListItem, useFromMeals, useUpdateListItem } from "@/lib/api/family";
import { type IsoDate, weekStart } from "@/lib/format";

const fail = (e: Error) => toast(e.message, "error");

/** Shared lists (SPEC 3.13), with this week's meal-plan groceries one tap away (SPEC 4). */
export function ListsCard({ lists, today }: { lists: SharedList[]; today: IsoDate }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const current = lists.find((l) => l.id === pickedId) ?? lists[0] ?? null;
  const addList = useAddList();
  const [newList, setNewList] = useState<string | null>(null);

  return (
    <section className="card" aria-labelledby="lists-h">
      <h2 id="lists-h" className="heading text-[25px]">
        Shared lists
      </h2>
      <div role="group" aria-label="Lists" className="mt-2 flex flex-wrap gap-1.5">
        {lists.map((l) => {
          const open = l.items.filter((i) => !i.done).length;
          const on = l.id === current?.id;
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={on}
              onClick={() => setPickedId(l.id)}
              className={`chip min-h-11 md:min-h-8 ${on ? "bg-ink text-surface" : ""}`}
            >
              {l.name} · {open}
            </button>
          );
        })}
        {newList === null ? (
          <button type="button" className="chip min-h-11 md:min-h-8" onClick={() => setNewList("")} aria-label="New list">
            <Plus size={13} aria-hidden /> List
          </button>
        ) : (
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (newList.trim())
                addList.mutate(newList.trim(), {
                  onSuccess: (l) => {
                    setPickedId(l.id);
                    setNewList(null);
                  },
                  onError: fail,
                });
            }}
          >
            <label className="sr-only" htmlFor="new-list">
              New list name
            </label>
            <input id="new-list" className="field h-11 w-36 md:h-8 md:min-h-8" value={newList} onChange={(e) => setNewList(e.target.value)} maxLength={60} placeholder="Name" autoFocus onBlur={() => !newList.trim() && setNewList(null)} />
          </form>
        )}
      </div>
      {current ? (
        <ListBody key={current.id} list={current} today={today} />
      ) : (
        <p className="mt-3 text-sm text-ink-2">Groceries, home, a trip: make a list and tick things off together.</p>
      )}
    </section>
  );
}

function ListBody({ list, today }: { list: SharedList; today: IsoDate }) {
  const update = useUpdateListItem();
  const removeItem = useDeleteListItem();
  const addItem = useAddListItem();
  const clear = useClearDone();
  const fromMeals = useFromMeals();
  const removeList = useDeleteList();
  const [text, setText] = useState("");
  const done = list.items.filter((i) => i.done).length;

  return (
    <div className="mt-3">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="chip min-h-11 bg-tint-sage text-green-ink md:min-h-8"
          onClick={() =>
            fromMeals.mutate(
              { listId: list.id, weekStart: weekStart(today) },
              {
                onSuccess: (l) => toast(l.items.length > list.items.length ? `Added ${l.items.length - list.items.length} from the meal plan` : "Nothing new in this week's meal plan"),
                onError: fail,
              },
            )
          }
        >
          From meal plan
        </button>
        <div className="flex gap-1">
          {done > 0 && (
            <button type="button" className="btn btn-ghost min-h-11 px-3 text-[12.5px] md:min-h-8" onClick={() => clear.mutate(list.id, { onError: fail })}>
              Clear {done} done
            </button>
          )}
          <button
            type="button"
            aria-label={`Delete the ${list.name} list`}
            className="grid size-11 place-items-center rounded-full text-muted hover:text-danger md:size-8"
            onClick={async () => (await confirm({ title: `Delete the “${list.name}” list?`, body: "Its items go with it.", action: "Delete" })) && removeList.mutate(list.id, { onError: fail })}
          >
            <Trash2 size={14} aria-hidden />
          </button>
        </div>
      </div>
      {list.items.length === 0 && <p className="py-2 text-sm text-muted">Nothing on this list yet.</p>}
      <ul>
        {list.items.map((i) => (
          <li key={i.id} className="group flex items-center gap-1">
            <CheckButton checked={i.done} label={i.text} onToggle={() => update.mutate({ id: i.id, body: { done: !i.done } }, { onError: fail })} />
            <span className={`min-w-0 flex-1 truncate text-[13.5px] ${i.done ? "text-muted line-through" : "text-ink"}`}>{i.text}</span>
            <button
              type="button"
              aria-label={`Remove ${i.text}`}
              onClick={() => removeItem.mutate(i.id, { onError: fail })}
              className="grid size-11 place-items-center rounded-full text-muted opacity-60 hover:text-danger group-hover:opacity-100 md:size-8"
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) addItem.mutate({ listId: list.id, text: text.trim() }, { onSuccess: () => setText(""), onError: fail });
        }}
      >
        <label className="sr-only" htmlFor={`add-${list.id}`}>
          Add an item to {list.name}
        </label>
        <input id={`add-${list.id}`} className="field min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="Add an item" />
        <button type="submit" className="btn btn-primary" disabled={!text.trim() || addItem.isPending}>
          Add
        </button>
      </form>
    </div>
  );
}
