"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { withTick } from "@/lib/savings";

import { api, type SavingsChallenge } from ".";

const KEY = ["savings"] as const;

/** The challenge, or null before it starts. */
export const useSavings = () => useQuery({ queryKey: KEY, queryFn: () => api.request("get", "/api/savings") });

export function useStartChallenge() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (startDate: string) => api.request("post", "/api/savings", { body: { start_date: startDate } }),
    onSuccess: (fresh) => queryClient.setQueryData(KEY, fresh),
  });
}

export function useResetChallenge() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("delete", "/api/savings"),
    onSuccess: () => queryClient.setQueryData(KEY, null),
  });
}

type Tick = { week: number; saved: boolean; today: string };

/** Tick or untick a week. The box flips at once; the server's answer then replaces the challenge. */
export function useTickWeek() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ week, saved }: Tick) => {
      const params = { params: { week } };
      return saved ? api.request("put", "/api/savings/weeks/{week}", params) : api.request("delete", "/api/savings/weeks/{week}", params);
    },
    onMutate: async ({ week, saved, today }) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const before = queryClient.getQueryData<SavingsChallenge | null>(KEY);
      queryClient.setQueryData<SavingsChallenge | null>(KEY, (c) => (c ? withTick(c, week, saved, today) : c));
      return { before };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(KEY, context?.before),
    onSuccess: (fresh) => queryClient.setQueryData(KEY, fresh),
  });
}
