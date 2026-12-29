"use client";

import { Search } from "lucide-react";

import { useCommands } from "./commands";

/** Opens search and commands where there's no keyboard shortcut (the phone's More page). */
export function SearchButton() {
  const { openSearch } = useCommands();
  return (
    <button type="button" onClick={openSearch} className="field flex items-center gap-3 rounded-full px-4 text-left text-muted">
      <Search size={18} aria-hidden />
      Search everything
    </button>
  );
}
