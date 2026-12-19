"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from ".";
import { refreshPlans } from "./goals";
import { inboxKey } from "./inbox";

/** What a sentence would save as. Nothing is written. */
export function useQuickAddPreview(text: string) {
  const trimmed = text.trim();
  return useQuery({
    queryKey: ["quick-add", trimmed],
    queryFn: () => api.request("post", "/api/quick-add/parse", { body: { text: trimmed } }),
    enabled: trimmed.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useQuickAdd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.request("post", "/api/quick-add", { body: { text } }),
    onSuccess: (result) =>
      result.saved_as === "todo" ? refreshPlans(queryClient) : queryClient.invalidateQueries({ queryKey: inboxKey }),
  });
}
