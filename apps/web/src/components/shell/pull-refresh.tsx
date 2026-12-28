"use client";

import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { buzz, PULL_AT } from "@/lib/haptics";
import { useMedia } from "@/lib/use-media";

/**
 * Pull down at the top of a page to refetch everything. Only in the installed app on a
 * touch screen: there the browser has no pull-to-refresh of its own.
 */
export function PullRefresh() {
  const installed = useMedia("(display-mode: standalone)");
  const touch = useMedia("(pointer: coarse)");
  const queryClient = useQueryClient();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const pulled = useRef(0);

  useEffect(() => {
    if (!installed || !touch) return;
    const down = (e: TouchEvent) => {
      // Scrolling inside a dialog or a picker's sheet is not a pull on the page.
      const inPanel = e.target instanceof Element && e.target.closest("dialog, [popover]");
      start.current = !inPanel && window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
      pulled.current = 0;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        if (pulled.current) setPull((pulled.current = 0));
        return;
      }
      const next = Math.min(dy * 0.5, PULL_AT * 1.4);
      if (pulled.current < PULL_AT && next >= PULL_AT) buzz(8);
      pulled.current = next;
      setPull(next);
    };
    const up = () => {
      const fire = pulled.current >= PULL_AT;
      start.current = null;
      pulled.current = 0;
      setPull(0);
      if (!fire) return;
      setBusy(true);
      void queryClient.invalidateQueries().finally(() => setBusy(false));
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, [installed, touch, queryClient]);

  if (!pull && !busy) return null;
  const ready = pull >= PULL_AT;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      style={{ transform: `translateY(${busy ? 16 : pull - 28}px)` }}
    >
      <span className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-[12.5px] text-ink-2 shadow-float">
        <RefreshCw
          size={14}
          aria-hidden
          className={busy ? "animate-spin motion-reduce:animate-none" : ""}
          style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }}
        />
        {busy ? "Refreshing…" : ready ? "Let go to refresh" : "Pull to refresh"}
      </span>
    </div>
  );
}
