"use client";

import { Droplets, Plus, Sprout, X } from "lucide-react";
import { type FormEvent, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { Person, Plant } from "@/lib/api";
import { useAddPlant, useDeletePlant, useWaterPlant } from "@/lib/api/family";
import { dueText, rhythmText } from "@/lib/family";

const fail = (e: Error) => toast(e.message, "error");

const tone = (days: number) => (days < 0 ? "bg-tint-peach" : days === 0 ? "bg-tint-sand" : "bg-surface-2");

/** Plants with a watering rhythm (SPEC 3.13); due ones also show in Needs attention. */
export function PlantsCard({ plants, people }: { plants: Plant[]; people: Person[] }) {
  const byId = new Map(people.map((p) => [p.id, p.name]));
  const water = useWaterPlant();
  const remove = useDeletePlant();
  const [adding, setAdding] = useState(false);
  const waterers = [...new Set(plants.map((p) => p.person_id).filter(Boolean))].map((id) => byId.get(id!)).filter(Boolean);

  return (
    <section id="plants" className="card scroll-mt-6" aria-labelledby="plants-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="plants-h" className="heading text-[25px]">
          Plants
        </h2>
        {waterers.length > 0 && <span className="text-[12px] text-muted">Watering turns: {waterers.join(", ")}</span>}
      </div>
      {plants.length === 0 && !adding && <p className="mt-2 text-sm text-ink-2">Add your plants and how often they need water; we&apos;ll nudge you on the day.</p>}
      <ul className="mt-3 grid grid-cols-2 gap-2.5">
        {plants.map((p) => (
          <li key={p.id} className={`group relative flex flex-col gap-1 rounded-[16px] p-3 ${tone(p.days_until)}`}>
            <Sprout size={20} className="text-green" aria-hidden />
            <p className="truncate pr-6 text-[13.5px] font-semibold text-ink">{p.name}</p>
            <p className="text-[12px] text-ink-2">
              {rhythmText(p.every_days)}
              {p.person_id && byId.get(p.person_id) ? ` · ${byId.get(p.person_id)}` : ""}
            </p>
            <p className={`text-[12px] font-semibold ${p.days_until < 0 ? "text-danger" : p.days_until === 0 ? "text-paper-accent" : "text-muted"}`}>
              {p.last_watered_on && p.days_until === p.every_days ? "Watered today" : dueText(p.days_until)}
            </p>
            {p.days_until <= 0 && (
              <button type="button" className="btn btn-ghost mt-1 min-h-11 px-3 text-[12.5px] md:min-h-8" onClick={() => water.mutate(p.id, { onError: fail })}>
                <Droplets size={14} aria-hidden /> Watered
              </button>
            )}
            <button
              type="button"
              aria-label={`Delete ${p.name}`}
              onClick={async () => (await confirm({ title: `Delete ${p.name}?`, action: "Delete" })) && remove.mutate(p.id, { onError: fail })}
              className="absolute top-1.5 right-1.5 grid size-11 place-items-center rounded-full text-muted opacity-60 hover:text-danger group-hover:opacity-100 md:size-8"
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {adding ? (
        <PlantForm people={people} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="btn btn-ghost mt-3 w-full" onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden /> Add a plant
        </button>
      )}
    </section>
  );
}

function PlantForm({ people, onDone }: { people: Person[]; onDone: () => void }) {
  const [name, setName] = useState("");
  const [every, setEvery] = useState(3);
  const [person, setPerson] = useState("");
  const add = useAddPlant();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ name: name.trim(), every_days: every, person_id: person || null }, { onSuccess: onDone, onError: fail });
  };
  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-2 rounded-[16px] bg-surface-2 p-3">
      <label className="sr-only" htmlFor="plant-name">
        Plant
      </label>
      <input id="plant-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Money plant" autoFocus data-autofocus />
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[12px] text-ink-2">
          Water every (days)
          <input type="number" min={1} max={60} className="field" value={every} onChange={(e) => setEvery(Math.min(60, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-ink-2">
          Who waters
          <Select value={person} onChange={setPerson}>
            <option value="">Anyone</option>
            {people
              .filter((p) => p.household)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || add.isPending}>
          Add plant
        </button>
      </div>
    </form>
  );
}
