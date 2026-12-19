"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type JournalEntry, type JournalWrite } from ".";

export const useJournalDay = (date: string | null) =>
  useQuery({
    queryKey: ["journal", "day", date],
    queryFn: () => api.request("get", "/api/journal/day/{day}", { params: { day: date! } }),
    enabled: date !== null,
    placeholderData: keepPreviousData,
  });

export const useMoodOverview = (year?: number) =>
  useQuery({
    queryKey: ["journal", "mood", year ?? null],
    queryFn: () => api.request("get", "/api/journal/mood", { query: { year: year ?? null } }),
  });

export const useJournalEntries = (q: string) =>
  useInfiniteQuery({
    queryKey: ["journal", "entries", q],
    queryFn: ({ pageParam }) =>
      api.request("get", "/api/journal/entries", { query: { before: pageParam ?? null, q: q || null, limit: 20 } }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_before,
    placeholderData: keepPreviousData,
  });

/** Saving a day refreshes the lists, mood charts, habits (Journal ticks) and Today (mood card). */
export function useWriteJournal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, body }: { date: string; body: JournalWrite }) =>
      api.request("put", "/api/journal/day/{day}", { params: { day: date }, body }),
    onSuccess: (entry: JournalEntry) => {
      queryClient.setQueryData(["journal", "day", entry.date], entry);
      return Promise.all(
        [
          ["journal", "entries"],
          ["journal", "mood"],
          ["habits"],
          ["progress"],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
}
