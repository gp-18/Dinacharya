"use client";

import { useSyncExternalStore } from "react";

type Toast = { id: number; message: string; tone: "ok" | "error" };

const TOAST_MS = 3500;
const NONE: Toast[] = [];
let toasts: Toast[] = NONE;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

/** Shows a short message at the bottom of the screen. Callable from anywhere. */
export function toast(message: string, tone: Toast["tone"] = "ok") {
  const id = nextId++;
  emit([...toasts, { id, message, tone }]);
  setTimeout(() => emit(toasts.filter((t) => t.id !== id)), TOAST_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Renders the toasts. Mounted once, in the signed-in layout. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => NONE);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-8"
    >
      {list.map((t) => (
        <p
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={`rise pointer-events-auto rounded-full px-5 py-2.5 text-sm font-medium shadow-float ${
            t.tone === "error" ? "bg-danger text-on-primary" : "bg-navy text-on-navy ring-1 ring-navy-border"
          }`}
        >
          {t.message}
        </p>
      ))}
    </div>
  );
}
