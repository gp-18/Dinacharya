"use client";

import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type EventCreate, type EventUpdate } from ".";

/** Events show on the calendar and in Today's Coming up and Needs attention. */
function refreshEvents(queryClient: QueryClient) {
  return Promise.all(
    ["events", "calendar", "today"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  );
}

export function useEvents(enabled: boolean) {
  return useQuery({ queryKey: ["events", "all"], queryFn: () => api.request("get", "/api/events/all"), enabled });
}

export function useSaveEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: EventCreate | EventUpdate }) =>
      id
        ? api.request("patch", "/api/events/{event_id}", { params: { event_id: id }, body: body as EventUpdate })
        : api.request("post", "/api/events", { body: body as EventCreate }),
    onSuccess: () => refreshEvents(queryClient),
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/events/{event_id}", { params: { event_id: id } }),
    onSuccess: () => refreshEvents(queryClient),
  });
}
