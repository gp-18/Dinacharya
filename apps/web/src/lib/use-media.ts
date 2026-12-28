"use client";

import { useSyncExternalStore } from "react";

/** True while the media query matches (false while prerendering). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", fn);
      return () => list.removeEventListener("change", fn);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Laptop width: Today keeps its two columns from here up. */
export const WIDE = "(min-width: 1024px)";
