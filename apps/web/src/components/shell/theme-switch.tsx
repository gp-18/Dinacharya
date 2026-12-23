"use client";

import { THEMES, type Theme } from "@/lib/theme";
import { useTheme } from "@/lib/use-theme";

const LABELS: Record<Theme, string> = { light: "Light", dark: "Dark", system: "Auto" };

/** Light / Dark / Auto segmented switch for the navy side menu. */
export function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  return (
    <div role="group" aria-label="Theme" className="flex gap-1 rounded-full bg-nav-active p-1">
      {THEMES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={theme === option}
          onClick={() => setTheme(option)}
          className="h-9 flex-1 rounded-full text-[12.5px] font-medium text-nav-muted transition-colors aria-pressed:bg-nav-pill aria-pressed:text-on-navy"
        >
          {LABELS[option]}
        </button>
      ))}
    </div>
  );
}
