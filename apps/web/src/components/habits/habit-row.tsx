"use client";

import { Check, Minus, Plus } from "lucide-react";

import type { Habit } from "@/lib/api";
import { useCheckIn } from "@/lib/api/habits";
import { buzz } from "@/lib/haptics";
import type { IsoDate } from "@/lib/format";
import { frequencyText, HABIT_COLORS, scheduledOn } from "@/lib/wellbeing";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** The round check-in button: one tap ticks (or adds one for count habits); tap again to undo. */
export function CheckCircle({ habit, today, size = "md" }: { habit: Habit; today: IsoDate; size?: "md" | "sm" }) {
  const check = useCheckIn();
  const color = HABIT_COLORS[habit.color];
  const counted = habit.target_count > 1;
  const next = habit.done_today ? 0 : counted ? habit.today_count + 1 : 1;
  const dim = size === "sm" ? "size-9" : "size-11";
  return (
    <button
      type="button"
      onClick={() => {
        if (next > habit.today_count) buzz();
        check.mutate({ id: habit.id, date: today, count: next, today, name: habit.name });
      }}
      aria-pressed={habit.done_today}
      aria-label={
        habit.done_today ? `Undo ${habit.name}` : counted ? `${habit.today_count}/${habit.target_count}: add one to ${habit.name}` : `Check in ${habit.name}`
      }
      className={`grid ${dim} shrink-0 place-items-center rounded-full border-2 transition-transform active:scale-90 ${
        habit.done_today ? `pop border-transparent ${color.bg} text-on-primary` : `border-current ${color.text} bg-surface`
      }`}
    >
      {habit.done_today ? (
        <Check size={18} strokeWidth={3} aria-hidden />
      ) : counted ? (
        <span className="text-[11px] font-semibold text-ink">
          {habit.today_count}/{habit.target_count}
        </span>
      ) : null}
    </button>
  );
}

/** One habit on the board: check-in, name, this week's cells and the streak. */
export function HabitRow({
  habit,
  today,
  selected,
  onSelect,
  onFreeze,
  freezesLeft,
}: {
  habit: Habit;
  today: IsoDate;
  selected: boolean;
  onSelect: () => void;
  onFreeze: () => void;
  freezesLeft: number;
}) {
  const check = useCheckIn();
  const color = HABIT_COLORS[habit.color];
  return (
    <li className={`flex items-center gap-3 rounded-tile px-2 py-2 ${selected ? "bg-surface-2" : ""}`}>
      <CheckCircle habit={habit} today={today} />
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left" aria-current={selected || undefined}>
        <span className="block truncate text-[14px] font-medium text-ink">{habit.name}</span>
        <span className="block truncate text-[12px] text-muted">{frequencyText(habit)}</span>
        {habit.skipped_today ? (
          <span className="mt-1 inline-flex items-center gap-1.5">
            <span className="chip bg-surface-2 text-ink-2">Day off · streak paused</span>
          </span>
        ) : (
          habit.missed_yesterday &&
          !habit.done_today && (
            <span className="mt-1 inline-flex items-center gap-1.5">
              <span className="chip bg-tint-peach text-danger">Don’t miss twice</span>
            </span>
          )
        )}
      </button>
      {habit.missed_yesterday && !habit.done_today && !habit.skipped_today && freezesLeft > 0 && (
        <button type="button" onClick={onFreeze} className="chip min-h-8 bg-tint-sky text-blue-ink" title="Keep the streak with a freeze">
          Use a freeze
        </button>
      )}
      {habit.target_count > 1 && habit.today_count > 0 && (
        <span className="hidden items-center gap-0.5 sm:flex">
          <button
            type="button"
            aria-label={`One less ${habit.unit ?? ""}`.trim()}
            onClick={() => check.mutate({ id: habit.id, date: today, count: habit.today_count - 1, today, name: habit.name })}
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <Minus size={14} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={`One more ${habit.unit ?? ""}`.trim()}
            onClick={() => check.mutate({ id: habit.id, date: today, count: habit.today_count + 1, today, name: habit.name })}
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <Plus size={14} aria-hidden />
          </button>
        </span>
      )}
      <ol className="hidden gap-1.5 md:flex" aria-label="This week">
        {habit.week.map((d, i) => {
          const done = d.count >= habit.target_count;
          const scheduled = scheduledOn(habit, d.date);
          return (
            <li
              key={d.date}
              title={`${DAY_LETTERS[i]} ${d.date}${done ? ": done" : ""}`}
              className={`size-[22px] rounded-md ${
                done ? color.bg : d.date > today || !scheduled ? "bg-transparent outline-1 -outline-offset-1 outline-border outline-dashed" : d.count > 0 ? color.soft : "bg-surface-2"
              }`}
            >
              <span className="sr-only">{`${DAY_LETTERS[i]}: ${done ? "done" : d.date > today ? "coming" : "not done"}`}</span>
            </li>
          );
        })}
      </ol>
      <span className="w-12 shrink-0 text-right font-mono text-[13px] text-ink" title="Current streak">
        {habit.streak} {habit.streak_unit}
      </span>
    </li>
  );
}
