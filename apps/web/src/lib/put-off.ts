/** Gentle rescheduling (SPEC 3.14): a to-do put off to a later day this many times gets a chip. */
export const PUT_OFF_AFTER = 3;

type Item = { done: boolean; time?: string | null; times_moved?: number | null };

/** Still open, moved at least 3 times and not given a time yet ("Schedule it" gives one). */
export function isPutOff(todo: Item): boolean {
  return !todo.done && !todo.time && (todo.times_moved ?? 0) >= PUT_OFF_AFTER;
}

/** The first small step replaces the big to-do; its note keeps where it came from. */
export function firstStepNote(title: string): string {
  return `First step of “${title}”`;
}
