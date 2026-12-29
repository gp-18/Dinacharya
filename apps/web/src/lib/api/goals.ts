"use client";

import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Goal, type GoalCreate, type GoalUpdate } from ".";

export const goalsKey = ["goals"] as const;

/** Goals change what today's goal to-dos look like, and the reverse; a to-do's time moves its block. */
export function refreshPlans(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: goalsKey }),
    queryClient.invalidateQueries({ queryKey: ["todos"] }),
    queryClient.invalidateQueries({ queryKey: ["calendar"] }),
    queryClient.invalidateQueries({ queryKey: ["time-blocks"] }),
  ]);
}

/** Goals whose period overlaps start..end. */
export function useGoals(start: string | null, end: string | null = start) {
  return useQuery({
    queryKey: [...goalsKey, start, end],
    queryFn: () => api.request("get", "/api/goals", { query: { start, end } }),
    enabled: start !== null,
  });
}

function useGoalMutation<V>(mutationFn: (vars: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => refreshPlans(queryClient) });
}

export function useSaveGoal() {
  return useGoalMutation(({ id, body }: { id?: string; body: GoalCreate | GoalUpdate }) =>
    id
      ? api.request("patch", "/api/goals/{goal_id}", { params: { goal_id: id }, body: body as GoalUpdate })
      : api.request("post", "/api/goals", { body: body as GoalCreate }),
  );
}

export function useDeleteGoal() {
  return useGoalMutation((id: string) => api.request("delete", "/api/goals/{goal_id}", { params: { goal_id: id } }));
}

export function useLogProgress() {
  return useGoalMutation(({ goal, value }: { goal: Goal; value: number }) =>
    api.request("post", "/api/goals/{goal_id}/logs", { params: { goal_id: goal.id }, body: { value } }),
  );
}

export function useAddStep() {
  return useGoalMutation(({ goalId, title, plannedDate }: { goalId: string; title: string; plannedDate?: string | null }) =>
    api.request("post", "/api/goals/{goal_id}/steps", {
      params: { goal_id: goalId },
      body: { title, planned_date: plannedDate ?? null },
    }),
  );
}

export function useUpdateStep() {
  return useGoalMutation(({ goalId, stepId, done }: { goalId: string; stepId: string; done: boolean }) =>
    api.request("patch", "/api/goals/{goal_id}/steps/{step_id}", {
      params: { goal_id: goalId, step_id: stepId },
      body: { done },
    }),
  );
}

export function useDeleteStep() {
  return useGoalMutation(({ goalId, stepId }: { goalId: string; stepId: string }) =>
    api.request("delete", "/api/goals/{goal_id}/steps/{step_id}", { params: { goal_id: goalId, step_id: stepId } }),
  );
}
