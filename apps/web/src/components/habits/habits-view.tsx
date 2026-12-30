"use client";

import { ArrowDown, ArrowUp, Archive, FileUp, Pencil, Sparkles } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { toast } from "@/components/ui/toast";
import type { Habit } from "@/lib/api";
import { importHabits, useFreezeHabit, useHabitBoard, useHabitHistory, useHabitSuggestions, useOrderHabits, useSaveHabit, useSkipHabit } from "@/lib/api/habits";
import { useRoutines } from "@/lib/api/routines";
import { addDays, formatDay, formatTime, type IsoDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { frequencyText, HABIT_COLORS, heatmap, nextDay, scheduledOn } from "@/lib/wellbeing";
import { useQueryClient } from "@tanstack/react-query";

import { HabitForm } from "./habit-form";
import { HabitRow } from "./habit-row";
import { ReminderTips } from "./reminder-tips";
import { RoutinesCard } from "./routines-card";

/** Habits (SPEC 3.8): today's check-ins on the left, the chosen habit's history on the right. */
export function HabitsView() {
  const today = useToday();
  const [showArchived, setShowArchived] = useState(false);
  const board = useHabitBoard(showArchived);
  const freeze = useFreezeHabit();
  // The cards above the list load together with it, so nothing jumps.
  const routines = useRoutines();
  const suggestions = useHabitSuggestions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<{ habit: Habit | null } | null>(null);

  const habits = board.data?.habits ?? [];
  const live = habits.filter((h) => !h.archived);
  const archived = habits.filter((h) => h.archived);
  // A habit is listed under Today only on its own days, from its start day on.
  const dueToday = live.filter((h) => today && scheduledOn(h, today));
  const otherDays = live.filter((h) => !dueToday.includes(h));
  const selected = habits.find((h) => h.id === selectedId) ?? dueToday[0] ?? otherDays[0] ?? null;

  const row = (h: Habit, next?: string) => (
    <HabitRow
      key={h.id}
      habit={h}
      today={today!}
      next={next}
      selected={selected?.id === h.id}
      onSelect={() => setSelectedId(h.id)}
      freezesLeft={board.data?.freezes_left ?? 0}
      onFreeze={() =>
        freeze.mutate(
          { id: h.id, date: addDays(today!, -1) },
          { onSuccess: () => toast("Streak kept with a freeze"), onError: (e) => toast(e.message, "error") },
        )
      }
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow min-h-4">
            {board.data &&
              `${board.data.due_today ? `${board.data.done_today} of ${board.data.due_today} done today` : "Nothing due today"} · ${board.data.freezes_left} streak ${
                board.data.freezes_left === 1 ? "freeze" : "freezes"
              } left this month`}
          </p>
          <h1 className="heading text-4xl text-ink md:text-[42px]">Habits</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportButton />
          <button type="button" className="btn btn-primary" onClick={() => setForm({ habit: null })}>
            New habit
          </button>
        </div>
      </header>

      {board.isPending || routines.isPending || suggestions.isPending || !today ? (
        <div className="card h-80 animate-pulse" aria-busy />
      ) : live.length === 0 && archived.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Start with one small habit"
          action={
            <button type="button" className="btn btn-primary" onClick={() => setForm({ habit: null })}>
              New habit
            </button>
          }
        >
          Every day, a few days a week, or chosen weekdays. Tick it in one tap and watch the streak grow. Or type “Gym every Mon Wed Fri
          7am” in quick add.
        </EmptyState>
      ) : (
        <>
          <ReminderTips habits={live} />
          <RoutinesCard habits={live} today={today} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="card" aria-labelledby="habits-today">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="habits-today" className="heading text-[25px]">
                Today
              </h2>
              <span className="text-xs text-muted">Tap the circle to check in · pick a row to see its history</span>
            </div>
            <ul className="flex flex-col gap-0.5">
              {dueToday.map((h) => row(h))}
            </ul>
            {dueToday.length === 0 && <p className="py-2 text-sm text-ink-2">No habits today.</p>}
            {otherDays.length > 0 && (
              <section className="mt-4 border-t border-border pt-4" aria-labelledby="habits-other">
                <h3 id="habits-other" className="text-[13px] font-semibold text-ink">
                  Other days
                </h3>
                <p className="mb-1 text-[12px] text-muted">Each one moves up to Today on its own days.</p>
                <ul className="flex flex-col gap-0.5">{otherDays.map((h) => row(h, nextText(h, today)))}</ul>
              </section>
            )}
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="mt-3 min-h-10 text-[13px] text-muted hover:text-ink"
              aria-expanded={showArchived}
            >
              {showArchived ? "Hide archived" : "Show archived"}
            </button>
            {showArchived && (
              <ul className="flex flex-col gap-1">
                {archived.length === 0 && <li className="text-[13px] text-muted">Nothing archived</li>}
                {archived.map((h) => (
                  <ArchivedRow key={h.id} habit={h} />
                ))}
              </ul>
            )}
          </section>
          {selected && <HabitDetail habit={selected} today={today} habits={live} group={dueToday.includes(selected) ? dueToday : otherDays} onEdit={() => setForm({ habit: selected })} />}
        </div>
        </>
      )}
      <HabitForm habit={form?.habit ?? null} open={form !== null} onClose={() => setForm(null)} />
    </div>
  );
}

/** When a habit that isn't on today comes up: "starts 5 Jan", "next tomorrow", "next Sat 2 Jan". */
function nextText(habit: Habit, today: IsoDate): string {
  const day = nextDay(habit, today);
  if (!day) return "";
  return `${habit.start_date > today ? "starts" : "next"} ${day === addDays(today, 1) ? "tomorrow" : formatDay(day)}`;
}

type DetailProps = {
  habit: Habit;
  today: IsoDate;
  habits: Habit[];
  /** The list it's shown in (Today or Other days): Move up and down go past its neighbours there. */
  group: Habit[];
  onEdit: () => void;
};

function HabitDetail({ habit, today, habits, group, onEdit }: DetailProps) {
  const history = useHabitHistory(habit.id);
  const order = useOrderHabits();
  const save = useSaveHabit();
  const routine = useRoutines().data?.find((r) => r.id === habit.routine_id);
  const color = HABIT_COLORS[habit.color];
  const grid = heatmap(history.data?.days ?? [], history.data?.frozen ?? [], habit.target_count, today, history.data?.skipped ?? []);
  const index = group.findIndex((h) => h.id === habit.id);
  const move = (by: number) => {
    const ids = habits.map((h) => h.id);
    const from = ids.indexOf(habit.id);
    const to = ids.indexOf(group[index + by].id);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    order.mutate(ids);
  };

  return (
    <section className="card" aria-labelledby="habit-detail">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="habit-detail" className="heading truncate text-[25px]">
            {habit.name}
          </h2>
          <p className="text-[12px] text-muted">
            {frequencyText(habit)}
            {habit.start_date > today && ` · starts ${formatDay(habit.start_date)}`}
            {habit.source !== "manual" && " · ticks itself"}
          </p>
        </div>
        <div className="flex items-center">
          <IconBtn label="Move up" disabled={index <= 0} onClick={() => move(-1)}>
            <ArrowUp size={15} aria-hidden />
          </IconBtn>
          <IconBtn label="Move down" disabled={index < 0 || index >= group.length - 1} onClick={() => move(1)}>
            <ArrowDown size={15} aria-hidden />
          </IconBtn>
          <IconBtn label="Edit habit" onClick={onEdit}>
            <Pencil size={15} aria-hidden />
          </IconBtn>
          <IconBtn
            label="Archive habit"
            onClick={() =>
              save.mutate({ id: habit.id, body: { archived: true } }, { onSuccess: () => toast(`“${habit.name}” archived`) })
            }
          >
            <Archive size={15} aria-hidden />
          </IconBtn>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[
          [`${habit.streak} ${habit.streak_unit}`, "current streak"],
          [`${habit.best_streak} ${habit.streak_unit}`, "best streak"],
          [habit.percent === null ? "—" : `${habit.percent}%`, "last 12 weeks"],
        ].map(([value, label]) => (
          <div key={label} className="rounded-tile bg-surface-2 px-3 py-2.5">
            <p className="heading text-[26px] leading-none text-ink">{value}</p>
            <p className="mt-1 text-[11.5px] text-muted">{label}</p>
          </div>
        ))}
      </div>

      <h3 className="mt-5 mb-2 text-[13px] font-semibold text-ink">Last 12 weeks</h3>
      <div className="flex max-w-[360px] gap-[5px] pb-1" role="img" aria-label={`Check-ins over the last 12 weeks for ${habit.name}`}>
        {grid.map((week) => (
          <div key={week[0].date} className="flex min-w-0 flex-1 flex-col gap-[5px]">
            {week.map((cell) => (
              <span
                key={cell.date}
                title={`${formatDay(cell.date)}${cell.frozen ? " · freeze" : cell.skipped ? " · day off" : ""}`}
                className={`aspect-square w-full rounded-[5px] ${
                  cell.future
                    ? "bg-transparent"
                    : cell.level === 3
                      ? color.bg
                      : cell.level > 0
                        ? color.soft
                        : cell.frozen
                          ? "bg-tint-sky outline-1 -outline-offset-1 outline-sky outline-dashed"
                          : cell.skipped
                            ? "bg-transparent outline-1 -outline-offset-1 outline-border outline-dashed"
                            : "bg-surface-2"
                }`}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12.5px] text-ink-2">
        {routine?.remind_at ? (
          <>
            <span className="font-semibold">Reminder:</span> with the {routine.name} routine, {formatTime(routine.remind_at)}
          </>
        ) : habit.remind_at ? (
          <>
            <span className="font-semibold">Reminder:</span> {formatTime(habit.remind_at)}
          </>
        ) : (
          "No reminder"
        )}
        {habit.frozen_yesterday && " · yesterday kept with a freeze"}
      </p>
      {habit.frequency !== "weekly_count" && <DaysOff habit={habit} today={today} />}
    </section>
  );
}

/** Plan a day off (travel, rest, a sick day): the streak pauses, and that day has no reminder. */
function DaysOff({ habit, today }: { habit: Habit; today: IsoDate }) {
  const skip = useSkipHabit();
  const tomorrow = addDays(today, 1);
  const choices = (
    [
      [today, "today"],
      [tomorrow, "tomorrow"],
    ] as const
  ).filter(([d]) => scheduledOn(habit, d) && !habit.skips.includes(d) && !(d === today && habit.done_today));
  const set = (date: IsoDate, off: boolean) =>
    skip.mutate(
      { id: habit.id, date, off },
      {
        onSuccess: () => toast(off ? "Day off planned · the streak pauses" : "Day off removed"),
        onError: (e) => toast(e.message, "error"),
      },
    );
  if (!choices.length && !habit.skips.length) return null;
  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="text-[13px] font-semibold text-ink">Day off</h3>
      <p className="mt-0.5 text-[12px] text-muted">The streak pauses instead of breaking, and there’s no reminder that day. Costs no freeze.</p>
      {habit.skips.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {habit.skips.map((d) => (
            <li key={d} className="chip min-h-11 gap-1 bg-surface-2 py-0 pr-1 text-ink-2">
              {d === today ? "Today" : d === tomorrow ? "Tomorrow" : formatDay(d)}
              <button
                type="button"
                className="min-h-11 rounded-full px-3 font-medium text-primary"
                aria-label={`Undo day off ${d === today ? "today" : d === tomorrow ? "tomorrow" : formatDay(d)}`}
                onClick={() => set(d, false)}
                disabled={skip.isPending}
              >
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {choices.map(([d, label]) => (
            <button key={d} type="button" className="btn btn-ghost min-h-11" onClick={() => set(d, true)} disabled={skip.isPending}>
              Skip {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ArchivedRow({ habit }: { habit: Habit }) {
  const save = useSaveHabit();
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg px-2 py-1">
      <span className="truncate text-[13px] text-ink-2">{habit.name}</span>
      <button type="button" className="btn btn-ghost min-h-9" onClick={() => save.mutate({ id: habit.id, body: { archived: false } })}>
        Restore
      </button>
    </li>
  );
}

function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            const r = await importHabits(file);
            toast(`Imported ${r.days_logged} check-ins${r.habits_created ? ` and ${r.habits_created} new habits` : ""}`);
            await queryClient.invalidateQueries({ queryKey: ["habits"] });
          } catch (error) {
            toast(error instanceof Error ? error.message : "Couldn't import that file", "error");
          } finally {
            setBusy(false);
          }
        }}
      />
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => input.current?.click()} title="CSV with a Date column">
        <FileUp size={15} aria-hidden /> {busy ? "Importing…" : "Import CSV"}
      </button>
    </>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40 md:size-9"
    >
      {children}
    </button>
  );
}
