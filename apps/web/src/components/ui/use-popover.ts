"use client";

import { type MouseEvent, useRef, useState } from "react";

/** Open state for a field button and its `Popover`. Spread `trigger` on the button. */
export function usePopover() {
  /** The button the open panel belongs to; null while closed. */
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // Pressing the button closes an open panel before the click arrives; the click must not reopen it.
  const wasOpen = useRef(false);
  return {
    anchor,
    show: setAnchor,
    /** Closed by the browser (Escape, tap outside). */
    dismissed: () => setAnchor(null),
    /** Closed by a choice: the keyboard goes back to the field. */
    close: () => {
      setAnchor(null);
      anchor?.focus({ preventScroll: true });
    },
    trigger: {
      onPointerDown: () => {
        wasOpen.current = anchor !== null;
      },
      onClick: (e: MouseEvent<HTMLElement>) => {
        const close = e.detail > 0 ? wasOpen.current : anchor !== null;
        // Safari doesn't focus a clicked button, and the menu's keys are read from it.
        e.currentTarget.focus({ preventScroll: true });
        setAnchor(close ? null : e.currentTarget);
        wasOpen.current = false;
      },
    },
  };
}
