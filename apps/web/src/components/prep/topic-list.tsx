"use client";

import { ExternalLink, FileText, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import type { PrepItem, PrepTrack } from "@/lib/api";
import { openPrepNote, useAddPrepItem, useDeletePrepItem, useUpdatePrepItem } from "@/lib/api/prep";

/** Tick a topic or problem done; open its notes; follow its link; remove it. */
export function TopicList({ items, notes = true }: { items: PrepItem[]; notes?: boolean }) {
  const update = useUpdatePrepItem();
  const remove = useDeletePrepItem();
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);

  const openNotes = async (item: PrepItem) => {
    setOpening(item.id);
    try {
      router.push(`/notes?page=${await openPrepNote(item.id)}`);
    } catch (error) {
      toast((error as Error).message);
      setOpening(null);
    }
  };

  return (
    <ul className="flex flex-col">
      {items.map((item) => {
        const done = item.status === "done";
        return (
          <li key={item.id} className="group flex items-center gap-1 border-b border-border last:border-b-0">
            <CheckButton
              checked={done}
              label={`${done ? "Mark not done" : "Mark done"}: ${item.title}`}
              onToggle={() => update.mutate({ id: item.id, body: { status: done ? "todo" : "done" } })}
            />
            <span className={`min-w-0 flex-1 py-2 text-[13.5px] ${done ? "text-muted" : "text-ink"}`}>
              {item.title}
              {item.status === "doing" && <span className="ml-1.5 text-xs text-muted">(in progress)</span>}
              {item.difficulty && <Difficulty level={item.difficulty} />}
            </span>
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer noopener"
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink md:size-9"
                aria-label={`Open ${item.title}`}
              >
                <ExternalLink size={15} aria-hidden />
              </a>
            )}
            {notes && (
              <button
                type="button"
                disabled={opening === item.id}
                onClick={() => openNotes(item)}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink md:size-9"
                aria-label={`Notes for ${item.title}`}
                title="Open notes"
              >
                <FileText size={15} aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => remove.mutate(item.id)}
              className="grid size-11 place-items-center rounded-full text-muted opacity-100 hover:bg-surface-2 hover:text-danger md:size-9 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
              aria-label={`Remove ${item.title}`}
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Difficulty({ level }: { level: NonNullable<PrepItem["difficulty"]> }) {
  const tone = level === "easy" ? "text-green-ink" : level === "medium" ? "text-paper-accent" : "text-danger";
  return <span className={`ml-2 text-[11.5px] font-semibold capitalize ${tone}`}>{level}</span>;
}

/** One-line add: a title, and for DSA a pattern. */
export function AddItem({ track, pattern, placeholder }: { track: PrepTrack; pattern?: string; placeholder: string }) {
  const add = useAddPrepItem();
  const [title, setTitle] = useState("");
  const [group, setGroup] = useState(pattern ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    add.mutate({ track, title: title.trim(), pattern: group.trim() }, { onSuccess: () => setTitle(""), onError: (err) => toast(err.message) });
  };
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap gap-2">
      <label className="sr-only" htmlFor={`add-${track}-${pattern ?? ""}`}>
        {placeholder}
      </label>
      <input
        id={`add-${track}-${pattern ?? ""}`}
        className="field min-w-0 flex-1"
        placeholder={placeholder}
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
      />
      {pattern === undefined && track === "dsa" && (
        <input
          className="field w-40"
          aria-label="Pattern"
          placeholder="Pattern"
          value={group}
          maxLength={60}
          onChange={(e) => setGroup(e.target.value)}
        />
      )}
      <button type="submit" className="btn btn-ghost size-11 p-0" aria-label="Add" disabled={add.isPending}>
        <Plus size={18} aria-hidden />
      </button>
    </form>
  );
}
