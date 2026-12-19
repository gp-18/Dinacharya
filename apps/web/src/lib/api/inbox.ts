"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from ".";

export const inboxKey = ["inbox"] as const;

/** Unsorted Inbox items, newest first. */
export function useInbox() {
  return useQuery({ queryKey: inboxKey, queryFn: () => api.request("get", "/api/inbox") });
}

export function useCaptureInbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.request("post", "/api/inbox", { body: { text } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxKey }),
  });
}

export function useDiscardInbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/inbox/{item_id}", { params: { item_id: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxKey }),
  });
}
