"use client";

import { X } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { LibraryBoard } from "@/lib/api";
import { useAddLearning, useDeleteLearning } from "@/lib/api/library";
import { formatDay, type IsoDate } from "@/lib/format";
import { hoursText, learnColumns, shortDay } from "@/lib/library";
import { HABIT_COLORS } from "@/lib/wellbeing";

type Color = keyof typeof HABIT_COLORS;

const LEVELS = ["bg-surface-2", "bg-primary/20", "bg-primary/45", "bg-primary/70", "bg-primary"] as const;

/** 12 weeks of learning minutes, plus time per topic (SPEC 3.13). */
export function LearningStreak({ board }: { board: LibraryBoard }) {
  const columns = learnColumns(board.heatmap);
  const total = board.heatmap.reduce((sum, d) => sum + d.minutes, 0);
  const active = board.heatmap.filter((d) => d.minutes > 0).length;
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="learning-streak">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="learning-streak" className="heading text-[25px]">
          Learning streak
        </h2>
        <span className="chip bg-tint-sky text-blue-ink">
          {board.learning_streak} {board.learning_streak === 1 ? "day" : "days"}
        </span>
      </div>
      <div
        className="flex max-w-[360px] gap-[4px]"
        role="img"
        aria-label={`Learning over the last 12 weeks: ${hoursText(total)} on ${active} ${active === 1 ? "day" : "days"}`}
      >
        {columns.map((week, w) => (
          <div key={week.find(Boolean)?.date ?? w} className="flex min-w-0 flex-1 flex-col gap-[4px]">
            {week.map((cell, d) =>
              cell ? (
                <span key={cell.date} title={`${formatDay(cell.date)} · ${cell.minutes ? hoursText(cell.minutes) : "nothing"}`} className={`aspect-square w-full rounded-[4px] ${LEVELS[cell.level]}`} />
              ) : (
                <span key={`${w}-${d}`} className="aspect-square w-full" />
              ),
            )}
          </div>
        ))}
      </div>
      {board.topics.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Time per topic">
          {board.topics.map((t) => (
            <li key={t.name} className={`chip text-ink ${HABIT_COLORS[t.color as Color]?.soft ?? "bg-surface-2"}`}>
              {t.name} · {hoursText(t.minutes)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Log what you study and the squares fill in.</p>
      )}
    </section>
  );
}

/** What you studied: add an entry, see the latest, delete a mistake. */
export function LearningLog({ board, today }: { board: LibraryBoard; today: IsoDate }) {
  const add = useAddLearning();
  const remove = useDeleteLearning();
  const listId = useId();
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [note, setNote] = useState("");

  // Topics used before that match what is typed so far: one tap instead of typing.
  const typed = topic.trim().toLowerCase();
  const topics = board.topics.filter((t) => t.name.toLowerCase().includes(typed) && t.name.toLowerCase() !== typed).slice(0, 5);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(
      { topic: topic.trim(), title: title.trim(), minutes, note: note.trim() },
      {
        onSuccess: () => {
          setTitle("");
          setNote("");
          toast("Logged");
        },
        onError: (err) => toast(err.message, "error"),
      },
    );
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="learning-log">
      <h2 id="learning-log" className="heading text-[25px]">
        Learning log
      </h2>
      <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
        <label className="col-span-2 flex flex-col gap-1">
          <span className="sr-only">What did you learn?</span>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="What did you learn?" required />
        </label>
        <label className="flex flex-col gap-1">
          <span className="sr-only">Topic</span>
          <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={40} placeholder="Topic, e.g. System design" required />
        </label>
        <label className="flex flex-col gap-1">
          <span className="sr-only">Minutes</span>
          <input className="field" type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-describedby={`${listId}-min`} required />
        </label>
        {topics.length > 0 && (
          <div role="group" aria-label="Your topics" className="col-span-2 flex flex-wrap gap-1.5">
            {topics.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => setTopic(t.name)}
                className="min-h-11 rounded-full border border-border px-3.5 text-[12.5px] font-medium text-ink-2 hover:border-border-strong hover:bg-surface-2 md:min-h-8"
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
        <label className="col-span-2 flex flex-col gap-1">
          <span className="sr-only">Note (optional)</span>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Note (optional)" />
        </label>
        <div className="col-span-2 flex items-center justify-between gap-2">
          <span id={`${listId}-min`} className="text-xs text-muted">
            Minutes spent
          </span>
          <button type="submit" className="btn btn-primary" disabled={add.isPending || !title.trim() || !topic.trim() || minutes < 1}>
            Add
          </button>
        </div>
      </form>

      {board.learning.length === 0 ? (
        <p className="text-sm text-muted">Nothing logged yet.</p>
      ) : (
        <ul className="flex max-h-[420px] flex-col overflow-y-auto pr-1">
          {board.learning.map((l) => (
            <li key={l.id} className="group flex items-start gap-2 border-t border-border py-2.5 first:border-t-0">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{l.title}</p>
                <p className="truncate text-xs text-muted">
                  {l.topic}
                  {l.note ? ` · ${l.note}` : ""}
                </p>
              </div>
              <span className="shrink-0 pt-0.5 text-xs text-ink-2">
                {hoursText(l.minutes)} · {shortDay(l.date, today)}
              </span>
              <button
                type="button"
                aria-label={`Delete “${l.title}”`}
                onClick={() => remove.mutate(l.id, { onError: (e) => toast(e.message, "error") })}
                className="-my-1.5 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger md:size-8"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
