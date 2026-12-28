"use client";

import { BellRing, X } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Habit } from "@/lib/api";
import { useHabitSuggestions, useSaveHabit } from "@/lib/api/habits";
import { formatTime } from "@/lib/format";

const KEY = "dina.habit-tips-dismissed";

function readDismissed(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** "You usually do Walk around 7:30": move its reminder there in one tap (SPEC 3.8). */
export function ReminderTips({ habits }: { habits: Habit[] }) {
  const { data } = useHabitSuggestions();
  const save = useSaveHabit();
  const [dismissed, setDismissed] = useState(readDismissed);

  const tips = (data ?? [])
    .map((s) => ({ ...s, habit: habits.find((h) => h.id === s.habit_id), key: `${s.habit_id}@${s.at}` }))
    .filter((s) => s.habit && !dismissed.includes(s.key));
  if (!tips.length) return null;

  const dismiss = (key: string) => {
    const next = [...dismissed, key].slice(-50);
    setDismissed(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  return (
    <section className="card flex flex-col gap-2" aria-labelledby="reminder-tips">
      <h2 id="reminder-tips" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <BellRing size={17} aria-hidden className="text-primary" />
        Better reminder times
      </h2>
      <ul className="flex flex-col gap-1.5">
        {tips.map(({ habit, at, samples, key }) => {
          const time = formatTime(at.slice(0, 5));
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-tile bg-surface-2 px-3 py-2">
              <p className="min-w-0 flex-1 basis-56 text-[13.5px] text-ink-2">
                You usually do <span className="font-medium text-ink">{habit!.name}</span> around {time}
                <span className="text-muted">
                  {" "}
                  ({samples} times in 4 weeks{habit!.remind_at ? `; reminder now ${formatTime(habit!.remind_at.slice(0, 5))}` : ""})
                </span>
              </p>
              <button
                type="button"
                className="btn btn-primary min-h-11"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(
                    { id: habit!.id, body: { remind_at: at.slice(0, 5) } },
                    { onSuccess: () => toast(`${habit!.name} will remind you at ${time}`), onError: (e) => toast(e.message, "error") },
                  )
                }
              >
                Remind at {time}
              </button>
              <button
                type="button"
                onClick={() => dismiss(key)}
                aria-label={`Keep ${habit!.name}'s reminder as it is`}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface"
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
