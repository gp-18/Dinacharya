"use client";

import { useSyncExternalStore } from "react";

import { Dialog } from "./dialog";

type Request = { title: string; body?: string; action: string };
type Pending = Request & { answer: (yes: boolean) => void };

let pending: Pending | null = null;
const listeners = new Set<() => void>();

function emit(next: Pending | null) {
  pending = next;
  for (const listener of listeners) listener();
}

/** Asks before something that can't be undone. Resolves to true when the user goes ahead. */
export function confirm(request: Request): Promise<boolean> {
  pending?.answer(false);
  return new Promise((resolve) => emit({ ...request, answer: resolve }));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Renders the question. Mounted once, beside the toasts. */
export function Confirmer() {
  const ask = useSyncExternalStore(subscribe, () => pending, () => null);
  const answer = (yes: boolean) => {
    ask?.answer(yes);
    emit(null);
  };
  return (
    <Dialog open={ask !== null} onClose={() => answer(false)} title={ask?.title ?? ""}>
      {ask?.body && <p className="text-sm text-ink-2">{ask.body}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-ghost" data-autofocus onClick={() => answer(false)}>
          Cancel
        </button>
        <button type="button" className="btn btn-danger" onClick={() => answer(true)}>
          {ask?.action}
        </button>
      </div>
    </Dialog>
  );
}
