"use client";

import { WifiOff } from "lucide-react";

import { useOnline } from "@/lib/use-online";

/** A quiet notice while offline: the service worker shows what was last loaded. */
export function OfflineBanner() {
  const online = useOnline();
  return (
    <div role="status" aria-live="polite" className={online ? "sr-only" : ""}>
      {!online && (
        <p className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-4 py-2 text-[13px] text-ink-2">
          <WifiOff size={15} aria-hidden className="shrink-0" />
          You’re offline · showing what was last loaded. Changes need a connection.
        </p>
      )}
    </div>
  );
}
