"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

const GAP = 6;
const EDGE = 12;

/** The field's visible label, for the sheet's title and the menu's accessible name. */
function labelOf(anchor: HTMLElement): string {
  const label = (anchor as HTMLButtonElement).labels?.[0]?.childNodes[0]?.textContent;
  return (anchor.getAttribute("aria-label") ?? label ?? "").trim();
}

/** Under the field when it fits, above it when there is more room there. */
function place(pop: HTMLElement, anchor: HTMLElement) {
  const a = anchor.getBoundingClientRect();
  pop.style.setProperty("--pop-min", `${a.width}px`);
  const below = window.innerHeight - a.bottom - GAP - EDGE;
  const above = a.top - GAP - EDGE;
  const up = pop.scrollHeight > below && above > below;
  pop.style.setProperty("--pop-max", `${Math.max(160, up ? above : below)}px`);
  const left = Math.min(a.left, window.innerWidth - pop.offsetWidth - EDGE);
  pop.style.setProperty("--pop-x", `${Math.max(EDGE, left)}px`);
  pop.style.setProperty("--pop-y", up ? `${Math.max(EDGE, a.top - GAP - pop.offsetHeight)}px` : `${a.bottom + GAP}px`);
}

type Props = {
  /** The field's button, from `usePopover`. */
  anchor: HTMLElement;
  onClose: () => void;
  className?: string;
  children: (label: string) => ReactNode;
};

/**
 * The panel a field opens: beside the field on a laptop, a bottom sheet on a phone (globals.css).
 * The browser's popover gives the top layer, Escape and the phone's back gesture. Mount it to open it.
 */
export function Popover({ anchor, onClose, className = "", children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const label = labelOf(anchor);

  useLayoutEffect(() => {
    const pop = ref.current;
    if (!pop) return;
    if (!pop.matches(":popover-open")) pop.showPopover();
    const update = () => place(pop, anchor);
    update();
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Node && pop.contains(e.target))) update();
    };
    // Like a native menu, the tap that closes the panel does nothing else (no dialog closing behind it).
    let outside = false;
    const down = (e: PointerEvent) => {
      const target = e.target as Node;
      outside = !pop.contains(target) && !anchor.contains(target);
    };
    const click = (e: MouseEvent) => {
      if (!outside) return;
      outside = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const resize = new ResizeObserver(update);
    resize.observe(pop);
    window.addEventListener("resize", update);
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("click", click, true);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", update);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("pointerdown", down, true);
      // The panel closes on the pointer's way down or up; its click still has to be caught.
      setTimeout(() => document.removeEventListener("click", click, true), 300);
    };
  }, [anchor]);

  return createPortal(
    <div ref={ref} popover="auto" className={`popover ${className}`} onToggle={(e) => e.newState === "closed" && onClose()}>
      <p aria-hidden className="popover-title">
        {label}
      </p>
      {children(label)}
    </div>,
    // Inside a modal dialog everything outside it is inert, so the panel has to live in the dialog.
    anchor.closest("dialog") ?? document.body,
  );
}
