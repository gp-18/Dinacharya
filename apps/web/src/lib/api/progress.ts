"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api } from ".";

export type ProgressPeriod = "day" | "week" | "month";

export function useProgress(period: ProgressPeriod, date: string | null) {
  return useQuery({
    queryKey: ["progress", period, date],
    queryFn: () => api.request("get", "/api/progress", { query: { period, date } }),
    enabled: date !== null,
    placeholderData: keepPreviousData,
  });
}
