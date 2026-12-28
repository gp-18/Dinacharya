"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { FamilyColor, Person } from "@/lib/api";
import { useAddPerson, useDeletePerson, useUpdatePerson } from "@/lib/api/family";
import { COLOR_ORDER, PERSON_COLORS } from "@/lib/family";

const RHYTHMS: { label: string; days: number | null }[] = [
  { label: "No rhythm", days: null },
  { label: "Every week", days: 7 },
  { label: "Every 2 weeks", days: 14 },
  { label: "Every month", days: 30 },
  { label: "Every 3 months", days: 90 },
];

type Props = { editing: { person: Person | null; colorIndex: number } | null; onClose: () => void };

/** Add or edit someone: household members take chore turns; a rhythm puts them in Keep in touch. */
export function PersonDialog({ editing, onClose }: Props) {
  return (
    <Dialog open={editing !== null} onClose={onClose} title={editing?.person ? `Edit ${editing.person.name}` : "Add a person"}>
      {editing && <PersonForm key={editing.person?.id ?? "new"} person={editing.person} colorIndex={editing.colorIndex} onDone={onClose} />}
    </Dialog>
  );
}

function PersonForm({ person, colorIndex, onDone }: { person: Person | null; colorIndex: number; onDone: () => void }) {
  const [name, setName] = useState(person?.name ?? "");
  const [relation, setRelation] = useState(person?.relation ?? "");
  const [household, setHousehold] = useState(person?.household ?? false);
  const [color, setColor] = useState<FamilyColor>(person?.color ?? COLOR_ORDER[colorIndex % COLOR_ORDER.length]);
  const [every, setEvery] = useState<number | null>(person?.keep_every_days ?? null);
  const add = useAddPerson();
  const update = useUpdatePerson();
  const remove = useDeletePerson();
  const rhythms = every !== null && !RHYTHMS.some((r) => r.days === every) ? [...RHYTHMS, { label: `Every ${every} days`, days: every }] : RHYTHMS;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { name: name.trim(), relation: relation.trim(), household, color, keep_every_days: every };
    const done = { onSuccess: onDone, onError: (err: Error) => toast(err.message, "error") };
    if (person) update.mutate({ id: person.id, body }, done);
    else add.mutate(body, done);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus data-autofocus />
        </Field>
        <Field label="Relation (optional)">
          <input className="field" value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={40} placeholder="Mom, friend from college" />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
        <input type="checkbox" checked={household} onChange={(e) => setHousehold(e.target.checked)} />
        Lives at home (takes turns with chores)
      </label>
      <Field label="Keep in touch">
        <Select value={every ?? ""} onChange={(v) => setEvery(v ? Number(v) : null)}>
          {rhythms.map((r) => (
            <option key={r.label} value={r.days ?? ""}>
              {r.label}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Colour</legend>
        <div className="flex flex-wrap gap-1">
          {COLOR_ORDER.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className="grid size-11 place-items-center rounded-full"
            >
              <span className={`size-7 rounded-full ${PERSON_COLORS[c].soft} ${color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`} />
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {person ? (
          <button
            type="button"
            className="btn btn-ghost text-danger"
            onClick={async () => {
              if (await confirm({ title: `Remove ${person.name}?`, body: "They also leave every chore rotation.", action: "Remove" }))
                remove.mutate(person.id, { onSuccess: onDone, onError: (err) => toast(err.message, "error") });
            }}
          >
            <Trash2 size={15} aria-hidden /> Remove
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || add.isPending || update.isPending}>
          {person ? "Save" : "Add person"}
        </button>
      </div>
    </form>
  );
}
