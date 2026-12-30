"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type DayPlanSave, type WeekPlanSave } from ".";

/** Everything a plan can change: the day's to-dos, blocks, the Inbox, goals and Progress. */
const TOUCHED = ["plan", "todos", "today", "timeblocks", "inbox", "goals", "progress", "calendar"];

function usePlanMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(TOUCHED.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

/** Plan my day: candidates, free time and the capacity check. */
export const useDayPlan = (day: string | null) =>
  useQuery({
    queryKey: ["plan", "day", day],
    queryFn: () => api.request("get", "/api/plan/day/{day}", { params: { day: day! } }),
    enabled: day !== null,
  });

export const useSaveDayPlan = (day: string) =>
  usePlanMutation((body: DayPlanSave) => api.request("put", "/api/plan/day/{day}", { params: { day }, body }));

/** Estimate vs actual and best focus hours (last 4 weeks). */
export const useInsights = () => useQuery({ queryKey: ["plan", "insights"], queryFn: () => api.request("get", "/api/plan/insights") });

/** Close the day: unfinished to-dos, Inbox count, journal and tomorrow's first block. */
export const useCloseDay = (day: string | null) =>
  useQuery({
    queryKey: ["plan", "close", day],
    queryFn: () => api.request("get", "/api/plan/close/{day}", { params: { day: day! } }),
    enabled: day !== null,
  });

export const useSaveCloseDay = (day: string) =>
  usePlanMutation((move: string[]) => api.request("post", "/api/plan/close/{day}", { params: { day }, body: { move } }));

/** Weekly planning for the week holding `start` (the next week when null). */
export const useWeekPlan = (start: string | null) =>
  useQuery({
    queryKey: ["plan", "week", start],
    queryFn: () => api.request("get", "/api/plan/week", { query: start ? { start } : {} }),
  });

export const useSaveWeekPlan = (start: string | null) =>
  usePlanMutation((body: WeekPlanSave) => api.request("put", "/api/plan/week", { query: start ? { start } : {}, body }));

/** Move unfinished own to-dos into the week being planned, spread over its emptiest days. */
export const useCarryIntoWeek = (start: string | null) =>
  usePlanMutation((body: { ids: string[]; days_off: number[] }) =>
    api.request("post", "/api/plan/week/carry", { query: start ? { start } : {}, body }),
  );

/** How days differ with enough sleep, a workout or an hour of focus (last 8 weeks). */
export const usePatterns = () =>
  useQuery({ queryKey: ["plan", "patterns"], queryFn: () => api.request("get", "/api/plan/patterns"), staleTime: 60 * 60 * 1000 });
