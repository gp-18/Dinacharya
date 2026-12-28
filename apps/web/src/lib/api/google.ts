"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from ".";

const googleKey = ["google"] as const;

/** The page Google sends the browser back to; it has to be listed in the Google Cloud project. */
export const googleReturn = () => `${window.location.origin}/settings/google`;

export function useGoogleStatus() {
  return useQuery({ queryKey: googleKey, queryFn: () => api.request("get", "/api/google") });
}

/** Leaves for Google's sign-in page. */
export function useConnectGoogle() {
  return useMutation({
    mutationFn: () => api.request("post", "/api/google/connect", { body: { redirect_uri: googleReturn() } }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
}

/** Back from Google: saves the sign-in, then runs the first sync. */
export function useFinishGoogle(onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { code: string; state: string }) => {
      await api.request("post", "/api/google/callback", { body });
      return api.request("post", "/api/google/sync");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries();
      onDone();
    },
  });
}

export function useSyncGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("post", "/api/google/sync"),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useDisconnectGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("delete", "/api/google"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: googleKey }),
  });
}
