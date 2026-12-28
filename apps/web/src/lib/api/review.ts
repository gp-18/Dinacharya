"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from ".";

/** One year's numbers (SPEC 3.5). `year` null means this year. */
export const useYearReview = (year: number | null) =>
  useQuery({
    queryKey: ["review", "year", year],
    queryFn: () => api.request("get", "/api/review/year", { query: year ? { year } : {} }),
    staleTime: 10 * 60 * 1000,
  });
