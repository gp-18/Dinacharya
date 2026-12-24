"use client";

import { useEffect } from "react";

/**
 * Keeps the screen on while `on` (focus mode with the timer running), so the ring stays in
 * view. The browser drops the lock when the page is hidden; take it again on return.
 * Browsers without the Screen Wake Lock API simply let the screen sleep.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const take = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) await next.release();
        else lock = next;
      } catch {
        // Low battery mode or not allowed: the screen just follows its normal timeout.
      }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
