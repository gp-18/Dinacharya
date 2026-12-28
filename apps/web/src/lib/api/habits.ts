"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isQueued, orQueue } from "@/lib/outbox";

import { api, type HabitBoard, type HabitCreate, type HabitUpdate } from ".";

const BOARD = ["habits", "board"] as const;

export const useHabitBoard = (archived = false) =>
  useQuery({
    queryKey: [...BOARD, archived],
    queryFn: () => api.request("get", "/api/habits", { query: { archived } }),
  });

export const useHabitHistory = (id: string | null) =>
  useQuery({
    queryKey: ["habits", "history", id],
    queryFn: () => api.request("get", "/api/habits/{habit_id}/history", { params: { habit_id: id! } }),
    enabled: id !== null,
  });

/** Habits show on Today and feed Progress. */
function useHabitMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all(["habits", "progress", "today"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useSaveHabit = () =>
  useHabitMutation(({ id, body }: { id: string | null; body: HabitCreate | HabitUpdate }) =>
    id
      ? api.request("patch", "/api/habits/{habit_id}", { params: { habit_id: id }, body: body as HabitUpdate })
      : api.request("post", "/api/habits", { body: body as HabitCreate }),
  );

export const useDeleteHabit = () =>
  useHabitMutation((id: string) => api.request("delete", "/api/habits/{habit_id}", { params: { habit_id: id } }));

export const useFreezeHabit = () =>
  useHabitMutation(({ id, date }: { id: string; date: string }) =>
    api.request("post", "/api/habits/{habit_id}/freeze", { params: { habit_id: id }, body: { date } }),
  );

/** A planned day off: the streak pauses instead of breaking. `off: false` undoes it. */
export const useSkipHabit = () =>
  useHabitMutation(({ id, date, off }: { id: string; date: string; off: boolean }) =>
    off
      ? api.request("post", "/api/habits/{habit_id}/skip", { params: { habit_id: id }, body: { date } })
      : api.request("delete", "/api/habits/{habit_id}/skip/{day}", { params: { habit_id: id, day: date } }),
  );

export const useOrderHabits = () =>
  useHabitMutation((ids: string[]) => api.request("put", "/api/habits/order", { body: { ids } }));

/** Check-ins update the board in place first, so the tap feels instant. `today` is the profile's day.
 *  Offline the tick stays on screen and waits in the outbox. */
export function useCheckIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date, count, name }: { id: string; date: string; count: number; today: string; name?: string }) =>
      orQueue(
        { method: "put", url: `/api/habits/${id}/check`, body: { date, count }, label: `${name ?? "Habit"}: ${count ? "ticked" : "unticked"}` },
        () => api.request("put", "/api/habits/{habit_id}/check", { params: { habit_id: id }, body: { date, count } }),
      ),
    onMutate: async ({ id, date, count, today }) => {
      await queryClient.cancelQueries({ queryKey: BOARD });
      queryClient.setQueriesData<HabitBoard>({ queryKey: BOARD }, (board) =>
        board
          ? {
              ...board,
              habits: board.habits.map((h) =>
                h.id !== id
                  ? h
                  : {
                      ...h,
                      today_count: date === today ? count : h.today_count,
                      done_today: date === today ? count >= h.target_count : h.done_today,
                      week: h.week.map((d) => (d.date === date ? { ...d, count } : d)),
                    },
              ),
            }
          : board,
      );
    },
    onSettled: (result) =>
      // Queued: refetching now would show the old (cached) board and hide the tick.
      isQueued(result)
        ? undefined
        : Promise.all(["habits", "progress", "today"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export async function importHabits(file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await api.send("post", "/api/habits/import", form)).json() as Promise<{
    habits_created: number;
    days_logged: number;
    skipped_rows: number;
  }>;
}

/** Reminder times worth suggesting: when each habit is usually ticked. */
export const useHabitSuggestions = () =>
  useQuery({
    queryKey: ["habits", "suggestions"],
    queryFn: () => api.request("get", "/api/habits/suggestions"),
    staleTime: 60 * 60 * 1000,
  });
