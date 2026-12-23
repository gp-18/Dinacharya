"use client";

import { type FormEvent, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { JournalEntry, JournalWrite } from "@/lib/api";
import { useWriteJournal } from "@/lib/api/journal";
import { formatLongDay, type IsoDate } from "@/lib/format";
import { MOODS } from "@/lib/wellbeing";

export const QUESTIONS: { key: keyof Omit<JournalWrite, "mood">; label: string; short: string }[] = [
  { key: "good", label: "What good happened today?", short: "What good happened?" },
  { key: "bad", label: "What bad happened today?", short: "What bad happened?" },
  { key: "improved", label: "What did I improve from yesterday to today?", short: "What did I improve from the day before?" },
  { key: "thankful", label: "What am I thankful for today?", short: "Thankful for" },
  { key: "future_note", label: "A note to my future self", short: "Note to my future self" },
];

/** The mood row: five chips, saved at once. */
export function MoodPicker({ date, mood, compact = false }: { date: IsoDate; mood: number | null; compact?: boolean }) {
  const write = useWriteJournal();
  return (
    <div role="radiogroup" aria-label="How was today overall?" className="flex flex-wrap gap-1.5">
      {MOODS.map((m) => {
        const on = mood === m.value;
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() =>
              write.mutate({ date, body: { mood: on ? null : m.value } }, { onError: (e) => toast(e.message, "error") })
            }
            className={`chip gap-1.5 ${compact ? "min-h-9 px-2.5" : "min-h-10 px-4"} ${on ? "bg-ink text-surface" : "border border-border bg-surface text-ink-2"}`}
          >
            <span aria-hidden className={`size-2 rounded-full ${m.bg}`} />
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

/** Tonight's five questions (SPEC 3.12). Mood saves on tap; answers on Save. */
export function EntryForm({ entry, today, streak }: { entry: JournalEntry; today: IsoDate; streak: number }) {
  const write = useWriteJournal();
  const [answers, setAnswers] = useState(() => Object.fromEntries(QUESTIONS.map((q) => [q.key, entry[q.key]])) as Record<string, string>);
  const dirty = QUESTIONS.some((q) => answers[q.key] !== entry[q.key]);
  const isToday = entry.date === today;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    write.mutate(
      { date: entry.date, body: answers },
      { onSuccess: () => toast(isToday ? "Today's entry saved" : "Entry saved"), onError: (err) => toast(err.message, "error") },
    );
  };

  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 bg-paper text-paper-ink" aria-labelledby="entry-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="entry-h" className="heading text-[25px]">
          {isToday ? "Today’s journal" : formatLongDay(entry.date)}
        </h2>
        <span className="text-xs text-paper-muted">Same five questions every night · about 5 minutes</span>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium">How was {isToday ? "today" : "that day"} overall?</span>
        <MoodPicker date={entry.date} mood={entry.mood} />
      </div>
      {QUESTIONS.map((q, i) => (
        <label key={q.key} className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">
            <span className="heading mr-2 text-[17px] text-paper-muted">{i + 1}</span>
            {q.label}
          </span>
          <textarea
            value={answers[q.key]}
            onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })}
            rows={2}
            maxLength={5000}
            className="field min-h-16 resize-y border-paper-border bg-surface text-ink"
          />
        </label>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-paper-muted">
          Writing streak: {streak} {streak === 1 ? "night" : "nights"} · reminder at 9:30 pm
        </span>
        <button type="submit" className="btn bg-inverse text-on-inverse hover:opacity-90" disabled={write.isPending || !dirty}>
          {isToday ? "Save today’s entry" : "Save entry"}
        </button>
      </div>
    </form>
  );
}
