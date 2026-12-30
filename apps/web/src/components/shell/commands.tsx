"use client";

import { Plus } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

import { CommandPalette } from "@/components/command-palette";
import { QuickAddDialog } from "@/components/quick-add-dialog";
import { Confirmer } from "@/components/ui/confirm";
import { Toaster } from "@/components/ui/toast";
import { isCommandK, isQuickAddKey } from "@/lib/shortcuts";

type Commands = { openQuickAdd: () => void; openSearch: () => void };

const CommandsContext = createContext<Commands | null>(null);

/** Opens quick add or the command palette from anywhere in the signed-in app. */
export function useCommands(): Commands {
  const commands = useContext(CommandsContext);
  if (!commands) throw new Error("useCommands must be used inside <CommandsProvider>");
  return commands;
}

/**
 * Owns quick add (N) and search and commands (Ctrl/Cmd+K): their keyboard
 * shortcuts, their dialogs, the phone's floating + and the toasts.
 */
export function CommandsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<"quick-add" | "search" | null>(null);
  const commands = useMemo<Commands>(
    () => ({ openQuickAdd: () => setOpen("quick-add"), openSearch: () => setOpen("search") }),
    [],
  );

  useEffect(() => {
    // The home-screen shortcut opens /today?open=quick-add; drop the flag so a reload doesn't reopen it.
    const url = new URL(window.location.href);
    if (url.searchParams.get("open") === "quick-add") {
      url.searchParams.delete("open");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      requestAnimationFrame(() => setOpen("quick-add"));
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isCommandK(event)) {
        event.preventDefault();
        setOpen((current) => (current === "search" ? null : "search"));
      } else if (isQuickAddKey(event)) {
        event.preventDefault();
        setOpen("quick-add");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = () => setOpen(null);

  return (
    <CommandsContext.Provider value={commands}>
      {children}
      <button
        type="button"
        onClick={commands.openQuickAdd}
        aria-label="Quick add"
        className="phone-bar fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full bg-primary text-on-primary shadow-float transition-transform duration-200 hover:-translate-y-0.5 active:scale-95 md:hidden"
      >
        <Plus size={26} aria-hidden />
      </button>
      <QuickAddDialog open={open === "quick-add"} onClose={close} />
      <CommandPalette open={open === "search"} onClose={close} onQuickAdd={commands.openQuickAdd} />
      <Confirmer />
      <Toaster />
    </CommandsContext.Provider>
  );
}
