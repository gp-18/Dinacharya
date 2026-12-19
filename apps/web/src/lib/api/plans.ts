"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Breakdown, type TripCreate, type TripUpdate } from ".";
import { refreshPlans } from "./goals";

const breakdownKey = (id: string) => ["goals", "breakdown", id] as const;

/** A target goal's weeks, days and chart. Under ["goals"], so goal saves refresh it. */
export function useBreakdown(goalId: string | null) {
  return useQuery({
    queryKey: breakdownKey(goalId ?? ""),
    queryFn: () => api.request("get", "/api/goals/{goal_id}/breakdown", { params: { goal_id: goalId! } }),
    enabled: goalId !== null,
  });
}

function useBreakdownMutation<V>(mutationFn: (vars: V) => Promise<Breakdown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (breakdown) => {
      queryClient.setQueryData(breakdownKey(breakdown.goal_id), breakdown);
      return refreshPlans(queryClient);
    },
  });
}

export function useSetTarget() {
  return useBreakdownMutation(
    ({ goalId, level, date, value }: { goalId: string; level: "week" | "day"; date: string; value: number }) =>
      api.request("put", "/api/goals/{goal_id}/targets", { params: { goal_id: goalId }, body: { level, date, value } }),
  );
}

export function useReplan() {
  return useBreakdownMutation((goalId: string) =>
    api.request("post", "/api/goals/{goal_id}/replan", { params: { goal_id: goalId } }),
  );
}

export function useCarryGoals() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (periodStart: string) =>
      api.request("post", "/api/goals/carry", { body: { period: "month", period_start: periodStart } }),
    onSuccess: () => refreshPlans(queryClient),
  });
}

const tripsKey = ["trips"] as const;

export function useTrips(enabled = true) {
  return useQuery({ queryKey: tripsKey, queryFn: () => api.request("get", "/api/trips"), enabled });
}

export function useSaveTrip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TripCreate | TripUpdate }) =>
      id
        ? api.request("patch", "/api/trips/{trip_id}", { params: { trip_id: id }, body: body as TripUpdate })
        : api.request("post", "/api/trips", { body: body as TripCreate }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tripsKey }),
        queryClient.invalidateQueries({ queryKey: ["calendar"] }),
      ]),
  });
}

export function useDeleteTrip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/trips/{trip_id}", { params: { trip_id: id } }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tripsKey }),
        queryClient.invalidateQueries({ queryKey: ["calendar"] }),
      ]),
  });
}
