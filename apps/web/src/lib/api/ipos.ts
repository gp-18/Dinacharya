"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type IpoApplication, type IpoApplicationUpdate } from ".";

const FEED = ["ipos", "feed"] as const;
const APPLICATIONS = ["ipos", "applications"] as const;

/** The IPO list as of the last update (twice a day). */
export const useIpoFeed = () => useQuery({ queryKey: FEED, queryFn: () => api.request("get", "/api/ipos"), staleTime: 10 * 60_000 });

/** Fetch the sites now; the server skips it if the last update is under 30 minutes old. */
export function useRefreshIpos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("post", "/api/ipos/refresh"),
    onSuccess: (fresh) => queryClient.setQueryData(FEED, fresh),
  });
}

export const useIpoApplications = () => useQuery({ queryKey: APPLICATIONS, queryFn: () => api.request("get", "/api/ipos/applications") });

export function useApplyIpo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { ipo_name: string; lots: number }) => api.request("post", "/api/ipos/applications", { body }),
    onSuccess: (created) => queryClient.setQueryData<IpoApplication[]>(APPLICATIONS, (list) => [created, ...(list ?? [])]),
  });
}

export function useUpdateApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: IpoApplicationUpdate & { id: string }) =>
      api.request("patch", "/api/ipos/applications/{application_id}", { params: { application_id: id }, body }),
    onSuccess: (fresh) => queryClient.setQueryData<IpoApplication[]>(APPLICATIONS, (list) => list?.map((a) => (a.id === fresh.id ? fresh : a))),
  });
}

export function useDeleteApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/ipos/applications/{application_id}", { params: { application_id: id } }),
    onSuccess: (_none, id) => queryClient.setQueryData<IpoApplication[]>(APPLICATIONS, (list) => list?.filter((a) => a.id !== id)),
  });
}
