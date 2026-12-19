"use client";

import { useEffect } from "react";

import { useProfile } from "@/lib/api/profile";
import { hasStoredTheme, setTheme } from "@/lib/use-theme";

/**
 * The theme is a per-device choice (localStorage). On a device that has never
 * chosen one, start from the theme saved in the profile.
 */
export function ThemeSync() {
  const { data } = useProfile();
  useEffect(() => {
    if (data && !hasStoredTheme()) setTheme(data.theme);
  }, [data]);
  return null;
}
