"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from ".";

const KEY = ["stored-backups"];

/** The weekly backups kept in Supabase Storage (SPEC 3.15). */
export const useStoredBackups = () => useQuery({ queryKey: KEY, queryFn: () => api.request("get", "/api/backup/stored") });

export function useBackUpNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("post", "/api/backup/stored"),
    onSuccess: (data) => queryClient.setQueryData(KEY, data),
  });
}

/** Open a stored backup through a link that works for five minutes. */
export function useDownloadStored() {
  return useMutation({
    mutationFn: async (name: string) => {
      const { url } = await api.request("get", "/api/backup/stored/{name}", { params: { name } });
      window.location.assign(url);
    },
  });
}
