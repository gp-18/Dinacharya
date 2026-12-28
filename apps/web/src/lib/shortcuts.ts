const NON_TEXT_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"]);

type MaybeElement = { tagName?: unknown; isContentEditable?: boolean; type?: string };

/** True when a key press is meant for a text field, so single-key shortcuts must ignore it. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as MaybeElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !NON_TEXT_INPUTS.has(el.type ?? "text");
}

type Keys = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">;

/** Ctrl+K on Windows/Linux, Cmd+K on a Mac. */
export function isCommandK(event: Keys): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k";
}

/** A bare "n": no modifier, not typing, nothing modal open. */
export function isQuickAddKey(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === "n" &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    !isTypingTarget(event.target) &&
    !document.querySelector("dialog[open], [popover]")
  );
}
