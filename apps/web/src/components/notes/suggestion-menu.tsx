"use client";

import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import { useSyncExternalStore } from "react";

export type MenuItem<V = unknown> = { key: string; label: string; meta?: string; value: V };
// The plugin hands the picked item straight back to its `command`; TipTap types that per extension.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Picked = any;

type State = {
  title: string;
  items: MenuItem[];
  index: number;
  rect: DOMRect | null;
  pick: (item: MenuItem) => void;
} | null;

/** A tiny store between a TipTap suggestion plugin (outside React) and the menu it shows. */
export function createMenuStore(title: string) {
  let state: State = null;
  const listeners = new Set<() => void>();
  const set = (next: State) => {
    state = next;
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };

  const show = (props: SuggestionProps<MenuItem, Picked>) =>
    set({
      title,
      items: props.items,
      index: Math.min(state?.index ?? 0, Math.max(props.items.length - 1, 0)),
      rect: props.clientRect?.() ?? null,
      pick: (item) => props.command(item),
    });

  /** The `render` option of a suggestion plugin. */
  const render = () => ({
    onStart: (props: SuggestionProps<MenuItem, Picked>) => {
      state = null;
      show(props);
    },
    onUpdate: show,
    onExit: () => set(null),
    onKeyDown: ({ event }: SuggestionKeyDownProps) => {
      if (!state || !state.items.length) return false;
      const n = state.items.length;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        set({ ...state, index: (state.index + (event.key === "ArrowDown" ? 1 : n - 1)) % n });
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        state.pick(state.items[state.index]);
        return true;
      }
      if (event.key === "Escape") {
        set(null);
        return true;
      }
      return false;
    },
  });

  return { subscribe, get: () => state, set, render };
}

export type MenuStore = ReturnType<typeof createMenuStore>;

/** The floating list for "/" blocks and @ links, placed under the caret. */
export function SuggestionMenu({ store }: { store: MenuStore }) {
  const state = useSyncExternalStore(store.subscribe, store.get, () => null);
  if (!state?.rect) return null;
  const top = Math.min(state.rect.bottom + 6, window.innerHeight - 320);
  const left = Math.min(state.rect.left, window.innerWidth - 270);
  return (
    <div
      role="listbox"
      aria-label={state.title}
      className="fixed z-50 max-h-80 w-64 overflow-y-auto rounded-xl border border-border bg-surface-raised p-1.5 shadow-float"
      style={{ top, left }}
      onMouseDown={(e) => e.preventDefault()} // keep focus in the editor
    >
      <p className="eyebrow px-2 pt-1 pb-1.5">{state.title}</p>
      {state.items.length === 0 ? (
        <p className="px-2 py-2 text-[13px] text-muted">Nothing matches</p>
      ) : (
        state.items.map((item, i) => (
          <button
            key={item.key}
            type="button"
            role="option"
            aria-selected={i === state.index}
            onClick={() => state.pick(item)}
            onMouseEnter={() => store.set({ ...state, index: i })}
            className={`flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-[13px] ${
              i === state.index ? "bg-row-active text-ink" : "text-ink-2"
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.meta && <span className="shrink-0 font-mono text-[11px] text-muted">{item.meta}</span>}
          </button>
        ))
      )}
    </div>
  );
}
