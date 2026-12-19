"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api } from ".";

export const MIN_SEARCH = 2;

/** Goals, to-dos and Inbox items whose text contains `q`. */
export function useSearch(q: string) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: ["search", trimmed],
    queryFn: () => api.request("get", "/api/search", { query: { q: trimmed } }),
    enabled: trimmed.length >= MIN_SEARCH,
    placeholderData: keepPreviousData,
  });
}
