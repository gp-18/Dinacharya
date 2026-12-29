"use client";

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Shloka, type TimeBlock, type TimeBlockCreate, type TimeBlockUpdate } from ".";

/** Sun times, thoughts, countdown and Needs attention for today. */
export function useTodaySummary(enabled: boolean) {
  return useQuery({ queryKey: ["today"], queryFn: () => api.request("get", "/api/today"), enabled });
}

/** Now, min and max in my city; null when the weather service can't be reached. Its own key, so Today's refreshes don't refetch it. */
export function useTodayWeather(enabled: boolean) {
  return useQuery({
    queryKey: ["weather", "today"],
    queryFn: () => api.request("get", "/api/today/weather"),
    enabled,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

const shlokaKey = (date: string) => ["gita", date] as const;

export function useShloka(date: string | null) {
  return useQuery({
    queryKey: shlokaKey(date ?? ""),
    queryFn: () => api.request("get", "/api/gita", { query: { date } }),
    enabled: date !== null,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

export function useMarkShloka() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, read }: { date: string; read: boolean }) =>
      read
        ? api.request("post", "/api/gita/read", { body: { date } })
        : api.request("delete", "/api/gita/read", { query: { date } }),
    onSuccess: (shloka: Shloka) => {
      queryClient.setQueryData(shlokaKey(shloka.date), shloka);
      // The streak shows on every day's card.
      return queryClient.invalidateQueries({ queryKey: ["gita"], predicate: (q) => q.queryKey[1] !== shloka.date });
    },
  });
}

const blocksKey = (date: string) => ["time-blocks", date] as const;

/** Blocks show on the timeline and the calendar, and a to-do's time follows its block. */
function refreshBlocks(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["time-blocks"] }),
    queryClient.invalidateQueries({ queryKey: ["calendar"] }),
    queryClient.invalidateQueries({ queryKey: ["todos"] }),
  ]);
}

export function useTimeBlocks(date: string | null) {
  return useQuery({
    queryKey: blocksKey(date ?? ""),
    queryFn: () => api.request("get", "/api/time-blocks", { query: { date } }),
    enabled: date !== null,
  });
}

export function useSaveBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TimeBlockCreate | TimeBlockUpdate }) =>
      id
        ? api.request("patch", "/api/time-blocks/{block_id}", { params: { block_id: id }, body: body as TimeBlockUpdate })
        : api.request("post", "/api/time-blocks", { body: body as TimeBlockCreate }),
    onSettled: () => refreshBlocks(queryClient),
  });
}

/** Moves or resizes a block; the new times show at once and roll back if the save fails. */
export function useMoveBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ block, start, end }: { block: TimeBlock; start: string; end: string }) =>
      api.request("patch", "/api/time-blocks/{block_id}", {
        params: { block_id: block.id },
        body: { start_time: start, end_time: end },
      }),
    onMutate: async ({ block, start, end }) => {
      const key = blocksKey(block.date);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TimeBlock[]>(key);
      queryClient.setQueryData<TimeBlock[]>(key, (list) =>
        list?.map((b) => (b.id === block.id ? { ...b, start_time: start, end_time: end } : b)),
      );
      return { key, previous };
    },
    onError: (_e, _v, context) => context?.previous && queryClient.setQueryData(context.key, context.previous),
    onSettled: () => refreshBlocks(queryClient),
  });
}

export function useDeleteBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/time-blocks/{block_id}", { params: { block_id: id } }),
    onSuccess: () => refreshBlocks(queryClient),
  });
}
