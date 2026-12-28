"use client";

import { useSyncExternalStore } from "react";

import { DEFAULT_LAYOUT, type Layout, LAYOUT_KEY, normalize } from "./today-layout";

const listeners = new Set<() => void>();
let cache: { raw: string | null; layout: Layout } | null = null;

function read(): Layout {
  const raw = window.localStorage.getItem(LAYOUT_KEY);
  if (cache?.raw !== raw) {
    let parsed: unknown = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    cache = { raw, layout: normalize(parsed) };
  }
  return cache.layout;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === LAYOUT_KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveTodayLayout(layout: Layout) {
  window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(normalize(layout)));
  listeners.forEach((fn) => fn());
}

/** This device's Today layout (the default while prerendering). */
export function useTodayLayout(): Layout {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_LAYOUT);
}
