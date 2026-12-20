"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";

import type { Person } from "@/lib/api";
import { useFamilyBoard } from "@/lib/api/family";
import { useToday } from "@/lib/use-today";

import { Avatar } from "./avatar";
import { ChoresCard } from "./chores-card";
import { DatesCard } from "./dates-card";
import { ListsCard } from "./lists-card";
import { PersonDialog } from "./person-dialog";
import { PlantsCard } from "./plants-card";
import { TouchCard } from "./touch-card";

/** Family (SPEC 3.13): whose turn, birthdays, shared lists, people to call and plants. */
export function FamilyView() {
  const today = useToday();
  const board = useFamilyBoard();
  const [editing, setEditing] = useState<{ person: Person | null; colorIndex: number } | null>(null);

  const people = board.data?.people ?? [];
  const household = people.filter((p) => p.household);
  const addPerson = () => setEditing({ person: null, colorIndex: people.length });
  const editPerson = (person: Person) => setEditing({ person, colorIndex: 0 });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            Home · {household.length} {household.length === 1 ? "person" : "people"}
          </p>
          <h1 className="heading text-4xl text-ink md:text-[42px]">Family</h1>
        </div>
        <div className="flex items-center gap-1">
          <ul className="flex items-center" aria-label="At home">
            {household.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => editPerson(p)} className="grid size-11 place-items-center rounded-full" aria-label={`Edit ${p.name}`}>
                  <Avatar person={p} size="sm" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-ghost" onClick={addPerson}>
            <UserPlus size={15} aria-hidden /> Add person
          </button>
        </div>
      </header>

      {board.isPending || !today ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-72 animate-pulse" aria-busy />
          ))}
        </div>
      ) : board.isError ? (
        <p className="card text-sm text-danger">Couldn&apos;t load Family. {board.error.message}</p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-4">
            <ChoresCard chores={board.data.chores} people={people} />
            <TouchCard people={people} today={today} onAdd={addPerson} onEdit={editPerson} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <DatesCard today={today} />
            <PlantsCard plants={board.data.plants} people={people} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:col-span-2 xl:col-span-1">
            <ListsCard lists={board.data.lists} today={today} />
          </div>
        </div>
      )}
      <PersonDialog editing={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
