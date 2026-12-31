"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { inOrder } from "@/lib/manifest";
import { isQueued, orQueue } from "@/lib/outbox";

import { api } from ".";
import type { components } from "./schema";

export type ManifestOverview = components["schemas"]["ManifestOverview"];
export type ManifestDay = components["schemas"]["ManifestDay"];
export type ManifestDayWrite = components["schemas"]["ManifestDayWrite"];
export type Manifestation = components["schemas"]["Manifestation"];

const KEY = ["manifest"] as const;

export const useManifest = () => useQuery({ queryKey: [...KEY, "overview"], queryFn: () => api.request("get", "/api/manifest") });

export const useManifestations = () =>
  useQuery({ queryKey: [...KEY, "entries"], queryFn: () => api.request("get", "/api/manifest/entries") });

/** Saves today's line or a session's lines. Offline it waits in the outbox (each save
 *  replaces whole parts, so sending it later is safe). */
export function useWriteManifestDay() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ day, body }: { day: string; body: ManifestDayWrite }) =>
      orQueue({ method: "put", url: `/api/manifest/days/${day}`, body, label: "3-6-9 lines" }, () =>
        api.request("put", "/api/manifest/days/{day}", { params: { day }, body }),
      ),
    onSuccess: (result) => {
      if (isQueued(result)) return;
      queryClient.setQueryData<ManifestOverview>([...KEY, "overview"], (old) =>
        old && old.today.date === result.date ? { ...old, today: result } : old,
      );
      // The streak and the 14-day dots follow from the saved day.
      return queryClient.invalidateQueries({ queryKey: [...KEY, "overview"], refetchType: "none" });
    },
  });
}

function useEntriesMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: [...KEY, "entries"] }) });
}

export const useAddManifestation = () =>
  useEntriesMutation((body: string) => api.request("post", "/api/manifest/entries", { body: { body } }));

export const useUpdateManifestation = () =>
  useEntriesMutation(({ id, ...body }: { id: string; body?: string; manifested?: boolean }) =>
    api.request("patch", "/api/manifest/entries/{entry_id}", { params: { entry_id: id }, body }),
  );

/** Saves my order. The list changes at once; quick moves are sent one after another, so the
 *  last one wins. */
export function useOrderManifestations() {
  const queryClient = useQueryClient();
  const entries = [...KEY, "entries"];
  const mutationKey = [...KEY, "order"];
  return useMutation({
    mutationKey,
    scope: { id: "manifest-order" },
    mutationFn: (ids: string[]) => api.request("put", "/api/manifest/entries/order", { body: { ids } }),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: entries });
      queryClient.setQueryData<Manifestation[]>(entries, (old) => old && inOrder(old, ids));
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) return queryClient.invalidateQueries({ queryKey: entries });
    },
  });
}

export const useDeleteManifestation = () =>
  useEntriesMutation((id: string) => api.request("delete", "/api/manifest/entries/{entry_id}", { params: { entry_id: id } }));
