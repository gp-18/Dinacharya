"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { isTheme, resolveTheme, THEME_STORAGE_KEY, type Theme } from "./theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = resolveTheme(theme, matchMedia(DARK_QUERY).matches);
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode: still apply for this page view.
  }
  apply(theme);
  listeners.forEach((notify) => notify());
}

/** Whether this device already has its own theme choice. */
export function hasStoredTheme(): boolean {
  try {
    return isTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return false;
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** The device's theme preference (light / dark / system), stored in localStorage. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as const);

  // Follow OS changes while the preference is "system".
  useEffect(() => {
    if (theme !== "system") return;
    const media = matchMedia(DARK_QUERY);
    const onChange = () => apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  return [theme, useCallback((next: Theme) => setTheme(next), [])];
}
