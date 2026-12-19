"use client";

import { useSyncExternalStore } from "react";

import { useProfile } from "@/lib/api/profile";

import { todayIn } from "./format";

const noop = () => () => {};

/** False while prerendering and hydrating, true in the browser after that. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

/**
 * Today's date in the profile's timezone (the browser's until the profile
 * loads). Null while prerendering, so a build never bakes in its own date.
 */
export function useToday(): string | null {
  const { data: profile } = useProfile();
  return useHydrated() ? todayIn(profile?.timezone) : null;
}
