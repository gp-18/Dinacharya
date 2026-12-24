"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isQueued, orQueue } from "@/lib/outbox";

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

/** Saves the sentence; offline it waits in the outbox and resolves to QUEUED. */
export function useQuickAdd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      orQueue({ method: "post", url: "/api/quick-add", body: { text }, label: text }, () =>
        api.request("post", "/api/quick-add", { body: { text } }),
      ),
    onSuccess: (result) => {
      if (isQueued(result)) return;
      return result.saved_as === "todo" ? refreshPlans(queryClient) : queryClient.invalidateQueries({ queryKey: inboxKey });
    },
  });
}
