"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type HealthDay, type HealthLogWrite, type MealWrite, type WorkoutWrite } from ".";

const dayKey = (date: string) => ["health", "day", date] as const;

export const useHealthDay = (date: string | null) =>
  useQuery({
    queryKey: dayKey(date ?? ""),
    queryFn: () => api.request("get", "/api/health/day/{day}", { params: { day: date! } }),
    enabled: date !== null,
    placeholderData: keepPreviousData,
  });

export const useMealWeek = (week: string | null) =>
  useQuery({
    queryKey: ["health", "meals", week],
    queryFn: () => api.request("get", "/api/health/meals", { query: { week: week! } }),
    enabled: week !== null,
    placeholderData: keepPreviousData,
  });

/** Every health write answers with the whole day, which replaces the cache. */
function useDayMutation<V>(fn: (vars: V) => Promise<HealthDay>, extra: string[][] = []) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (day) => {
      queryClient.setQueryData(dayKey(day.date), day);
      return Promise.all([["progress"], ["today"], ...extra].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

export const useWriteHealth = () =>
  useDayMutation(({ date, body }: { date: string; body: HealthLogWrite }) =>
    api.request("put", "/api/health/day/{day}", { params: { day: date }, body }),
  );

export const useWriteWorkout = () =>
  useDayMutation(
    ({ date, body }: { date: string; body: WorkoutWrite }) =>
      api.request("put", "/api/health/workout/{day}", { params: { day: date }, body }),
    [["habits"]],
  );

export const useTickSelfCare = () =>
  useDayMutation(({ id, date, done }: { id: string; date: string; done: boolean }) =>
    api.request("put", "/api/health/self-care/{item_id}/day/{day}", { params: { item_id: id, day: date }, body: { done } }),
  );

export const useAddSelfCare = () =>
  useDayMutation((name: string) => api.request("post", "/api/health/self-care", { body: { name } }));

export const useArchiveSelfCare = () =>
  useDayMutation((id: string) =>
    api.request("patch", "/api/health/self-care/{item_id}", { params: { item_id: id }, body: { archived: true } }),
  );

export function useWriteMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: MealWrite) => api.request("put", "/api/health/meals", { body }),
    onSuccess: (week) => queryClient.setQueryData(["health", "meals", week.week_start], week),
  });
}
