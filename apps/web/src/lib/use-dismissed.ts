"use client";

import { useState } from "react";

function read(storageKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Suggestions waved away on this device: the dismissed keys, and a way to add one. */
export function useDismissed(storageKey: string) {
  const [dismissed, setDismissed] = useState(() => read(storageKey));
  const dismiss = (key: string) => {
    const next = [...dismissed, key].slice(-50);
    setDismissed(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Storage full or blocked: it stays dismissed until the page reloads.
    }
  };
  return { dismissed, dismiss };
}
