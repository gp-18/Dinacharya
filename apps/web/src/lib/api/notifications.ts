"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from ".";

export function usePushStatus() {
  return useQuery({ queryKey: ["push"], queryFn: () => api.request("get", "/api/push") });
}

export function useTelegramStatus() {
  return useQuery({ queryKey: ["telegram"], queryFn: () => api.request("get", "/api/telegram") });
}

export function useTelegramLinkCode() {
  return useMutation({ mutationFn: () => api.request("post", "/api/telegram/link-code") });
}

export function useUnlinkTelegram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("delete", "/api/telegram/link"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["telegram"] }),
  });
}

export function useTestPush() {
  return useMutation({ mutationFn: () => api.request("post", "/api/push/test") });
}

export async function savePushSubscription(sub: PushSubscription) {
  const json = sub.toJSON();
  await api.request("post", "/api/push/subscriptions", {
    body: {
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      user_agent: navigator.userAgent.slice(0, 300),
    },
  });
}

export async function removePushSubscription(endpoint: string) {
  await api.request("post", "/api/push/unsubscribe", { body: { endpoint } });
}

/** Whether the server's 5-minute reminder job is still running. */
export function useReminderHealth() {
  return useQuery({
    queryKey: ["reminder-health"],
    queryFn: () => api.request("get", "/api/reminders/health"),
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });
}
