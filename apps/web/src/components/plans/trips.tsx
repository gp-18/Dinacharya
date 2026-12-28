"use client";

import { Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { PackingItem, Trip } from "@/lib/api";
import { useDeleteTrip, useSaveTrip, useTrips } from "@/lib/api/plans";
import { daysBetween, formatAmount, formatRange, type IsoDate } from "@/lib/format";

import { PostcardScene } from "./postcard-scene";

const SCENES: { value: Trip["scene"]; label: string }[] = [
  { value: "hills", label: "Hills" },
  { value: "beach", label: "Beach" },
  { value: "lake", label: "Lake" },
  { value: "city", label: "City" },
  { value: "desert", label: "Desert" },
  { value: "snow", label: "Snow" },
];

/** "In 7 days", "Now", "Idea" or "Done" for a trip, from today. */
export function tripWhen(trip: Trip, today: IsoDate): { text: string; tone: string } {
  if (!trip.start_date) return { text: "Idea", tone: "bg-tint-sand text-paper-accent" };
  const end = trip.end_date ?? trip.start_date;
  if (end < today) return { text: "Done", tone: "bg-surface-2 text-muted" };
  if (trip.start_date <= today) return { text: "Now", tone: "bg-tint-sage text-green-ink" };
  const n = daysBetween(today, trip.start_date);
  return { text: n === 1 ? "Tomorrow" : `In ${n} days`, tone: "bg-tint-sage text-green-ink" };
}

export function TripsSection({ today }: { today: IsoDate }) {
  const { data: trips, isPending, isError } = useTrips();
  const [editing, setEditing] = useState<{ trip: Trip | null } | null>(null);

  return (
    <section id="trips" aria-labelledby="trips-heading" className="scroll-mt-6">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="trips-heading" className="heading text-[25px]">
          Trips
        </h2>
        <Link href="/calendar" className="text-[12.5px] text-primary underline underline-offset-2">
          On the calendar
        </Link>
      </div>
      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your trips. Try reloading.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-[18px]">
          {isPending
            ? [0, 1].map((i) => <li key={i} className="card h-64 animate-pulse" aria-hidden />)
            : trips.map((trip) => (
                <li key={trip.id}>
                  <Postcard trip={trip} today={today} onOpen={() => setEditing({ trip })} />
                </li>
              ))}
          <li>
            <button
              type="button"
              onClick={() => setEditing({ trip: null })}
              className="grid h-full min-h-48 w-full place-items-center rounded-card border-2 border-dashed border-border text-[13px] text-ink-2 hover:border-primary hover:text-primary"
            >
              <span className="flex items-center gap-1.5">
                <Plus size={16} aria-hidden /> Add a trip
              </span>
            </button>
          </li>
        </ul>
      )}
      <TripDialog editing={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

function Postcard({ trip, today, onOpen }: { trip: Trip; today: IsoDate; onOpen: () => void }) {
  const when = tripWhen(trip, today);
  const packed = trip.packing.filter((p) => p.done).length;
  const dates = trip.start_date ? formatRange(trip.start_date, trip.end_date ?? trip.start_date) : "Dates not set";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="card-lift w-full rotate-[-0.6deg] rounded-[6px] border border-paper-border bg-paper p-2.5 pb-4 text-left text-paper-ink shadow-card odd:rotate-[0.6deg]"
    >
      <PostcardScene scene={trip.scene} />
      <span className="mt-2.5 flex items-start justify-between gap-2 px-1">
        <span className="heading text-[22px] leading-tight">{trip.title}</span>
        <span className={`chip shrink-0 ${when.tone}`}>{when.text}</span>
      </span>
      <span className="block px-1 text-[12px] text-paper-muted">
        {dates}
        {trip.note && ` · ${trip.note}`}
      </span>
      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12px] text-paper-muted">
        {trip.packing.length > 0 && (
          <span>
            Packing {packed} of {trip.packing.length}
          </span>
        )}
        {trip.budget !== null && <span>Budget {formatAmount(trip.budget, "₹")}</span>}
        {trip.booking && <span>{trip.booking}</span>}
      </span>
    </button>
  );
}

function TripDialog({ editing, onClose }: { editing: { trip: Trip | null } | null; onClose: () => void }) {
  const trip = editing?.trip ?? null;
  return (
    <Dialog open={editing !== null} onClose={onClose} title={trip ? trip.title : "New trip"}>
      {editing && <TripForm key={trip?.id ?? "new"} trip={trip} onDone={onClose} />}
    </Dialog>
  );
}

function TripForm({ trip, onDone }: { trip: Trip | null; onDone: () => void }) {
  const [title, setTitle] = useState(trip?.title ?? "");
  const [note, setNote] = useState(trip?.note ?? "");
  const [start, setStart] = useState(trip?.start_date ?? "");
  const [end, setEnd] = useState(trip?.end_date ?? "");
  const [scene, setScene] = useState<Trip["scene"]>(trip?.scene ?? "hills");
  const [budget, setBudget] = useState(trip?.budget?.toString() ?? "");
  const [booking, setBooking] = useState(trip?.booking ?? "");
  const [packing, setPacking] = useState<PackingItem[]>(trip?.packing ?? []);
  const [item, setItem] = useState("");
  const save = useSaveTrip();
  const remove = useDeleteTrip();

  const addItem = () => {
    const text = item.trim();
    if (!text) return;
    setPacking((list) => [...list, { text, done: false }]);
    setItem("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        id: trip?.id,
        body: {
          title: title.trim(),
          note: note.trim() || null,
          start_date: start || null,
          end_date: end || null,
          scene,
          budget: budget === "" ? null : Number(budget),
          booking: booking.trim() || null,
          packing,
        },
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Where">
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Udaipur" maxLength={300} required autoFocus={!trip} data-autofocus={!trip || undefined} />
        </Field>
        <Field label="Note">
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="with family" maxLength={300} />
        </Field>
        <Field label="From">
          <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" className="field" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Scene">
          <select className="field" value={scene} onChange={(e) => setScene(e.target.value as Trip["scene"])}>
            {SCENES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Budget (₹)">
          <input type="number" inputMode="decimal" min={0} step="any" className="field" value={budget} onChange={(e) => setBudget(e.target.value)} />
        </Field>
      </div>
      <Field label="Booking">
        <input className="field" value={booking} onChange={(e) => setBooking(e.target.value)} placeholder="Train booked" maxLength={30} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-ink-2">
          Packing list {packing.length > 0 && `· ${packing.filter((p) => p.done).length} of ${packing.length}`}
        </legend>
        <ul className="flex flex-col">
          {packing.map((p, i) => (
            <li key={`${p.text}-${i}`} className="flex items-center gap-2">
              <label className="flex min-h-11 flex-1 items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={p.done}
                  onChange={() => setPacking((list) => list.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                />
                <span className={p.done ? "text-muted line-through" : ""}>{p.text}</span>
              </label>
              <button
                type="button"
                aria-label={`Remove ${p.text}`}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
                onClick={() => setPacking((list) => list.filter((_, j) => j !== i))}
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input
            className="field flex-1"
            value={item}
            onChange={(e) => setItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItem();
              }
            }}
            placeholder="Add an item"
            aria-label="New packing item"
            maxLength={300}
          />
          <button type="button" className="btn btn-ghost" onClick={addItem} disabled={!item.trim()}>
            Add
          </button>
        </div>
      </fieldset>

      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <div className="flex items-center gap-2">
        {trip && (
          <button
            type="button"
            className="btn px-3 text-danger hover:bg-tint-peach"
            disabled={remove.isPending}
            onClick={() => remove.mutate(trip.id, { onSuccess: onDone, onError: (error) => toast(error.message, "error") })}
          >
            <Trash2 size={16} aria-hidden />
            Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !title.trim()}>
          {trip ? "Save" : "Add trip"}
        </button>
      </div>
    </form>
  );
}
