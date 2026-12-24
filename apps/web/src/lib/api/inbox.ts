"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isQueued, orQueue } from "@/lib/outbox";

import { api, type InboxSort } from ".";

export const inboxKey = ["inbox"] as const;

/** Unsorted Inbox items, newest first. */
export function useInbox() {
  return useQuery({ queryKey: inboxKey, queryFn: () => api.request("get", "/api/inbox") });
}

/** Park a thought in the Inbox: typed on the page, a focus-mode distraction note or shared
 *  from another app. Offline it waits in the outbox. */
export function useCaptureInbox(source: "typed" | "focus_note" | "shared" = "typed") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      orQueue({ method: "post", url: "/api/inbox", body: { text, source }, label: text.slice(0, 60) }, () =>
        api.request("post", "/api/inbox", { body: { text, source } }),
      ),
    onSuccess: (result) => (isQueued(result) ? undefined : queryClient.invalidateQueries({ queryKey: inboxKey })),
  });
}

/** Send an item to Today, a day, a note or an expense (or delete it). */
export function useSortInbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: InboxSort & { id: string }) =>
      api.request("post", "/api/inbox/{item_id}/sort", { params: { item_id: id }, body }),
    onSuccess: () => Promise.all(["inbox", "todos", "today", "notes", "money", "calendar", "plan"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}
