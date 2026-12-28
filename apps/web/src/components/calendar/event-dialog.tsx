"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { CalEvent } from "@/lib/api";
import { useDeleteEvent, useSaveEvent } from "@/lib/api/events";
import {
  buildRrule,
  type Ends,
  FREQ_LABEL,
  type Freq,
  OFFSETS_ALL_DAY,
  OFFSETS_TIMED,
  offsetLabel,
  parseRrule,
} from "@/lib/events";
import type { IsoDate } from "@/lib/format";

type Kind = CalEvent["kind"];

const KIND_LABEL: Record<Kind, string> = {
  event: "Event",
  reminder: "Reminder",
  birthday: "Birthday",
  anniversary: "Anniversary",
};
const YEARLY: Kind[] = ["birthday", "anniversary"];

type Props = { editing: { event: CalEvent | null; date: IsoDate; kind?: Kind } | null; onClose: () => void };

/** New or edit an event, birthday, anniversary or reminder (SPEC 3.3). */
export function EventDialog({ editing, onClose }: Props) {
  const event = editing?.event ?? null;
  return (
    <Dialog open={editing !== null} onClose={onClose} title={event ? `Edit ${KIND_LABEL[event.kind].toLowerCase()}` : "New event"}>
      {editing && <EventForm key={event?.id ?? editing.date} event={event} date={editing.date} kind={editing.kind} onDone={onClose} />}
    </Dialog>
  );
}

export function EventForm({ event, date, kind: newKind = "event", onDone }: { event: CalEvent | null; date: IsoDate; kind?: Kind; onDone: () => void }) {
  const initial = parseRrule(event?.rrule ?? (YEARLY.includes(newKind) ? "FREQ=YEARLY" : null));
  const [title, setTitle] = useState(event?.title ?? "");
  const [kind, setKind] = useState<Kind>(event?.kind ?? newKind);
  const [start, setStart] = useState(event?.start_date ?? date);
  const [time, setTime] = useState(event?.time?.slice(0, 5) ?? "");
  const [freq, setFreq] = useState<Freq>(initial.freq);
  const [interval, setInterval] = useState(initial.interval);
  const [ends, setEnds] = useState<Ends>(initial.ends);
  const [offsets, setOffsets] = useState<number[] | null>(event?.remind_offsets ?? null);
  const [note, setNote] = useState(event?.note ?? "");
  const save = useSaveEvent();
  const remove = useDeleteEvent();

  const allDay = !time;
  // Until someone picks reminders, show the API's defaults (on the day at 9 am, or 30 min before).
  const chosen = offsets ?? (allDay ? [0] : [30]);
  const choices = allDay ? OFFSETS_ALL_DAY : OFFSETS_TIMED;

  const pickKind = (next: Kind) => {
    setKind(next);
    if (YEARLY.includes(next) && freq === "none") setFreq("YEARLY");
  };
  const toggleOffset = (m: number) =>
    setOffsets(chosen.includes(m) ? chosen.filter((o) => o !== m) : [...chosen, m].sort((a, b) => a - b));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      title: title.trim(),
      kind,
      start_date: start,
      time: time || null,
      rrule: buildRrule({ freq, interval, ends }),
      remind_offsets: chosen,
      note: note.trim(),
    };
    save.mutate(
      { id: event?.id, body },
      { onSuccess: () => (toast(event ? "Saved" : `${KIND_LABEL[kind]} added`), onDone()) },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label={kind === "birthday" ? "Whose birthday" : "What"}>
        <input
          className="field"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "birthday" ? "Asha" : "Dentist"}
          maxLength={300}
          required
          autoFocus={!event} data-autofocus={!event || undefined}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Kind</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => pickKind(k)}
              className={`chip min-h-11 px-3.5 ${kind === k ? "bg-primary text-on-primary" : "bg-surface-2 text-ink-2 hover:text-ink"}`}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4">
        <Field label={kind === "birthday" ? "Birth date" : kind === "anniversary" ? "Wedding date" : "Date"}>
          <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Time (empty = all day)">
          <input type="time" className="field" value={time} onChange={(e) => (setTime(e.target.value), setOffsets(null))} />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Repeats">
          <select className="field" value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
            {(Object.keys(FREQ_LABEL) as Freq[]).map((f) => (
              <option key={f} value={f}>
                {FREQ_LABEL[f]}
              </option>
            ))}
          </select>
        </Field>
        {freq !== "none" && (
          <Field label="Every">
            <input
              type="number"
              className="field"
              min={1}
              max={99}
              value={interval}
              onChange={(e) => setInterval(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
        )}
      </div>

      {freq !== "none" && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Ends">
            <select
              className="field"
              value={ends.kind}
              onChange={(e) => {
                const k = e.target.value as Ends["kind"];
                setEnds(k === "on" ? { kind: "on", date: start } : k === "after" ? { kind: "after", count: 10 } : { kind: "never" });
              }}
            >
              <option value="never">Never</option>
              <option value="on">On a date</option>
              <option value="after">After a number of times</option>
            </select>
          </Field>
          {ends.kind === "on" && (
            <Field label="Last date">
              <input type="date" className="field" min={start} value={ends.date} onChange={(e) => setEnds({ kind: "on", date: e.target.value })} required />
            </Field>
          )}
          {ends.kind === "after" && (
            <Field label="Times">
              <input
                type="number"
                className="field"
                min={1}
                max={999}
                value={ends.count}
                onChange={(e) => setEnds({ kind: "after", count: Math.max(1, Number(e.target.value) || 1) })}
              />
            </Field>
          )}
        </div>
      )}

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">
          Remind me {allDay && <span className="font-normal text-muted">(all-day reminders come at 9 am)</span>}
        </legend>
        <div className="flex flex-wrap gap-2">
          {choices.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={chosen.includes(m)}
              onClick={() => toggleOffset(m)}
              className={`chip min-h-11 px-3.5 ${chosen.includes(m) ? "bg-tint-sky text-blue-ink" : "bg-surface-2 text-ink-2 hover:text-ink"}`}
            >
              {offsetLabel(m, allDay)}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Note (optional)">
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </Field>

      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <div className="flex items-center gap-2">
        {event && (
          <button
            type="button"
            className="btn px-3 text-danger hover:bg-tint-peach"
            disabled={remove.isPending}
            onClick={() => remove.mutate(event.id, { onSuccess: onDone, onError: (error) => toast(error.message, "error") })}
          >
            <Trash2 size={16} aria-hidden />
            Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !title.trim()}>
          {event ? "Save" : `Add ${KIND_LABEL[kind].toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}
