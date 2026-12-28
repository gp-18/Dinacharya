import type { Habit, Routine } from "./api";
import type { IsoDate } from "./format";
import { scheduledOn } from "./wellbeing";

type Step = Pick<Habit, "id" | "frequency" | "weekdays" | "start_date" | "skipped_today" | "archived" | "done_today">;

/** The routine's habits asked for today, in checklist order (planned days off left out). */
export function stepsToday<H extends Step>(routine: Pick<Routine, "habit_ids">, habits: readonly H[], today: IsoDate): H[] {
  const byId = new Map(habits.map((h) => [h.id, h]));
  return routine.habit_ids.flatMap((id) => {
    const h = byId.get(id);
    return h && !h.archived && !h.skipped_today && scheduledOn(h, today) ? [h] : [];
  });
}

/** Move the item at `index` one place up (-1) or down (1). */
export function reorder<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}
