"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { TimeBlock } from "@/lib/api";
import { useDeleteBlock, useSaveBlock } from "@/lib/api/today";
import type { IsoDate } from "@/lib/format";

type Kind = TimeBlock["kind"];

export const KIND_LABEL: Record<Kind, string> = {
  focus: "Focus",
  family: "Family",
  errands: "Errands",
  health: "Health",
  reading: "Reading",
  other: "Other",
};

export const KIND_STYLE: Record<Kind, string> = {
  focus: "border-primary/30 bg-tint-sky text-blue-ink",
  family: "border-coral/30 bg-tint-peach text-ink",
  errands: "border-amber/30 bg-tint-sand text-ink",
  health: "border-green/30 bg-tint-sage text-green-ink",
  reading: "border-violet/30 bg-tint-lavender text-violet-ink",
  other: "border-border bg-surface-2 text-ink",
};

type Props = { editing: { block: TimeBlock | null } | null; date: IsoDate; onClose: () => void };

export function BlockDialog({ editing, date, onClose }: Props) {
  const block = editing?.block ?? null;
  return (
    <Dialog open={editing !== null} onClose={onClose} title={block ? "Edit block" : "New block"}>
      {editing && <BlockForm key={block?.id ?? "new"} block={block} date={date} onDone={onClose} />}
    </Dialog>
  );
}

function BlockForm({ block, date, onDone }: { block: TimeBlock | null; date: IsoDate; onDone: () => void }) {
  const [title, setTitle] = useState(block?.title ?? "");
  const [kind, setKind] = useState<Kind>(block?.kind ?? "focus");
  const [start, setStart] = useState(block?.start_time.slice(0, 5) ?? "09:00");
  const [end, setEnd] = useState(block?.end_time.slice(0, 5) ?? "10:00");
  const save = useSaveBlock();
  const remove = useDeleteBlock();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: block?.id, body: { title: title.trim(), kind, start_time: start, end_time: end, ...(block ? {} : { date }) } },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="What">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deep work: DSA" maxLength={300} required autoFocus={!block} data-autofocus={!block || undefined} />
      </Field>
      <Field label="Kind">
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {Object.entries(KIND_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Starts">
          <input type="time" step={900} className="field" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Ends">
          <input type="time" step={900} className="field" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </Field>
      </div>
      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <div className="flex items-center gap-2">
        {block && (
          <button
            type="button"
            className="btn px-3 text-danger hover:bg-tint-peach"
            disabled={remove.isPending}
            onClick={() => remove.mutate(block.id, { onSuccess: onDone, onError: (error) => toast(error.message, "error") })}
          >
            <Trash2 size={16} aria-hidden />
            Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !title.trim()}>
          {block ? "Save" : "Add block"}
        </button>
      </div>
    </form>
  );
}
