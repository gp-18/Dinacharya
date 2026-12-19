"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type CalendarItem } from ".";
import { refreshPlans } from "./goals";

const calendarKey = (start: string, end: string) => ["calendar", start, end] as const;

export function useCalendar(start: string | null, end: string | null) {
  return useQuery({
    queryKey: calendarKey(start ?? "", end ?? ""),
    queryFn: () => api.request("get", "/api/calendar", { query: { start: start!, end: end! } }),
    enabled: start !== null && end !== null,
    placeholderData: keepPreviousData,
  });
}

/** Drops a to-do, block or one-off event on another day; it moves at once and goes back if the save fails. */
export function useMoveItem(start: string, end: string) {
  const queryClient = useQueryClient();
  const key = calendarKey(start, end);
  return useMutation({
    mutationFn: async ({ item, date }: { item: CalendarItem; date: string }) => {
      if (item.kind === "event") {
        await api.request("patch", "/api/events/{event_id}", { params: { event_id: item.ref_id }, body: { start_date: date } });
      } else if (item.kind === "block") {
        await api.request("patch", "/api/time-blocks/{block_id}", { params: { block_id: item.ref_id }, body: { date } });
      } else {
        await api.request("patch", "/api/todos/{todo_id}", { params: { todo_id: item.ref_id }, body: { date } });
      }
    },
    onMutate: async ({ item, date }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<CalendarItem[]>(key);
      queryClient.setQueryData<CalendarItem[]>(key, (list) =>
        list?.map((i) => (i.kind === item.kind && i.ref_id === item.ref_id ? { ...i, date } : i)),
      );
      return { previous };
    },
    onError: (_e, _v, context) => context?.previous && queryClient.setQueryData(key, context.previous),
    onSettled: () =>
      Promise.all([
        refreshPlans(queryClient),
        ...["time-blocks", "events", "today"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })),
      ]),
  });
}
