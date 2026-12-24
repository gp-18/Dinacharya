"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { withTick } from "@/lib/savings";

import { api, type SavingsChallenge, type SavingsChallengeCreate } from ".";

const KEY = ["savings"] as const;

export const useSavings = () => useQuery({ queryKey: KEY, queryFn: () => api.request("get", "/api/savings") });

function useSavingsMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }) });
}

export const useCreateChallenge = () =>
  useSavingsMutation((body: SavingsChallengeCreate) => api.request("post", "/api/savings", { body }));

export const useRenameChallenge = () =>
  useSavingsMutation(({ id, title }: { id: string; title: string }) =>
    api.request("patch", "/api/savings/{challenge_id}", { params: { challenge_id: id }, body: { title } }),
  );

export const useDeleteChallenge = () =>
  useSavingsMutation((id: string) => api.request("delete", "/api/savings/{challenge_id}", { params: { challenge_id: id } }));

type Tick = { id: string; week: number; saved: boolean; today: string };

/** Tick or untick a week. The box flips at once; the server's answer then replaces the challenge. */
export function useTickWeek() {
  const queryClient = useQueryClient();
  const replace = (id: string, change: (c: SavingsChallenge) => SavingsChallenge) =>
    queryClient.setQueryData<SavingsChallenge[]>(KEY, (list) => list?.map((c) => (c.id === id ? change(c) : c)));
  return useMutation({
    mutationFn: ({ id, week, saved }: Tick) => {
      const params = { params: { challenge_id: id, week } };
      return saved
        ? api.request("put", "/api/savings/{challenge_id}/weeks/{week}", params)
        : api.request("delete", "/api/savings/{challenge_id}/weeks/{week}", params);
    },
    onMutate: async ({ id, week, saved, today }) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const before = queryClient.getQueryData<SavingsChallenge[]>(KEY);
      replace(id, (c) => withTick(c, week, saved, today));
      return { before };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(KEY, context?.before),
    onSuccess: (fresh, { id }) => replace(id, () => fresh),
  });
}
