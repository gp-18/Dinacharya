"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Profile, type ProfileSettings } from ".";

export const profileKey = ["me"] as const;

export function useProfile() {
  return useQuery({ queryKey: profileKey, queryFn: () => api.request("get", "/api/me") });
}

export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: ProfileSettings) => api.request("put", "/api/me", { body: settings }),
    onSuccess: (profile: Profile) => queryClient.setQueryData(profileKey, profile),
  });
}
