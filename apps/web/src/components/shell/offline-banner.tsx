"use client";

import { CloudUpload, WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

import { readOutbox, subscribeOutbox } from "@/lib/outbox";
import { useOnline } from "@/lib/use-online";

const pendingCount = () => readOutbox().length;

/** A quiet notice while offline, and how many changes are waiting to be sent. */
export function OfflineBanner() {
  const online = useOnline();
  const pending = useSyncExternalStore(subscribeOutbox, pendingCount, () => 0);
  const waiting = pending > 0 ? ` ${pending} waiting to send.` : "";
  const shown = !online || pending > 0;
  return (
    <div role="status" aria-live="polite" className={shown ? "" : "sr-only"}>
      {!online ? (
        <p className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-4 py-2 text-[13px] text-ink-2">
          <WifiOff size={15} aria-hidden className="shrink-0" />
          You’re offline · showing what was last loaded. Quick add, expenses and habit ticks are kept here and sent when
          you’re back.{waiting}
        </p>
      ) : (
        pending > 0 && (
          <p className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-4 py-2 text-[13px] text-ink-2">
            <CloudUpload size={15} aria-hidden className="shrink-0" />
            Sending {pending} {pending === 1 ? "change" : "changes"} saved offline…
          </p>
        )
      )}
    </div>
  );
}
