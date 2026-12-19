"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getSupabase } from "@/lib/supabase/browser";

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

/** Only the editable fields, in the shape PUT /api/me expects. */
export function toSettings(profile: Profile): ProfileSettings {
  const { id, created_at, updated_at, ...settings } = profile;
  return settings;
}

/** The signed-in Supabase user (email, when they joined). */
export function useAuthUser() {
  return useQuery({
    queryKey: ["auth-user"],
    queryFn: async () => {
      const { data, error } = await getSupabase().auth.getUser();
      if (error) throw error;
      return data.user;
    },
    staleTime: 5 * 60_000,
  });
}
