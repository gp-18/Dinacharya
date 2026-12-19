"use client";

import Link from "next/link";

import { CheckCircle } from "@/components/habits/habit-row";
import { MoodPicker } from "@/components/journal/today-entry";
import { useHabitBoard } from "@/lib/api/habits";
import { useJournalDay, useMoodOverview } from "@/lib/api/journal";
import type { IsoDate } from "@/lib/format";
import { moodBg, moodLabel, scheduledOn } from "@/lib/wellbeing";

/** Today's habits with streaks (SPEC 3.1); "Don't miss twice" ones first. */
export function HabitsCard({ today }: { today: IsoDate }) {
  const board = useHabitBoard();
  const habits = (board.data?.habits ?? [])
    .filter((h) => !h.archived && (scheduledOn(h, today) || h.frequency === "weekly_count"))
    .sort((a, b) => Number(b.missed_yesterday && !b.done_today) - Number(a.missed_yesterday && !a.done_today));
  return (
    <section className="card card-lift" aria-labelledby="today-habits-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="today-habits-h" className="heading text-[25px]">
          Habits
        </h2>
        {board.data && (
          <span className="text-xs text-muted">
            {board.data.done_today} of {board.data.due_today} done
          </span>
        )}
      </div>
      {board.data && habits.length === 0 ? (
        <p className="mt-1 text-sm text-ink-2">
          Nothing due today.{" "}
          <Link href="/habits" className="font-medium text-primary">
            Add a habit
          </Link>
        </p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {habits.slice(0, 7).map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-1">
              <CheckCircle habit={h} today={today} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] text-ink">{h.name}</span>
                {h.missed_yesterday && !h.done_today && <span className="chip mt-0.5 bg-tint-peach text-danger">Don’t miss twice</span>}
              </span>
              <span className="font-mono text-[12px] text-muted">
                {h.streak} {h.streak_unit}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/habits" className="mt-2 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        All habits
      </Link>
    </section>
  );
}

/** Mood this week with today's picker (SPEC 3.1). */
export function MoodCard({ today }: { today: IsoDate }) {
  const day = useJournalDay(today);
  const mood = useMoodOverview();
  const week = mood.data?.week;
  return (
    <section className="card card-lift" aria-labelledby="mood-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="mood-h" className="heading text-[25px]">
          Mood this week
        </h2>
        {week?.word && (
          <span className="text-xs text-muted">
            {week.word} · {week.average}
          </span>
        )}
      </div>
      {week && (
        <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label="This week's moods">
          {week.days.map((d) => (
            <li key={d.date} className="flex flex-col items-center gap-1">
              <span className={`h-6 w-full rounded-md ${moodBg(d.mood)} ${d.date === today ? "ring-2 ring-ink/30" : ""}`} title={moodLabel(d.mood) ?? "No mood"} />
              <span className="text-[10.5px] text-muted">
                {new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 mb-1.5 text-[13px] text-ink-2">How is today going?</p>
      <MoodPicker date={today} mood={day.data?.mood ?? null} compact />
      <Link href="/journal" className="mt-3 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        Write tonight’s journal
      </Link>
    </section>
  );
}
