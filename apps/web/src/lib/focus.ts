/** Focus mode helpers (SPEC 3.14): which to-do to focus on and its step checklist. */

type Pickable = { id: string; done: boolean; pinned: boolean };

/** The to-do asked for in the URL, else the first open pinned one, else the first open one. */
export function pickTask<T extends Pickable>(todos: readonly T[], wanted: string | null): T | null {
  if (wanted) {
    const asked = todos.find((t) => t.id === wanted);
    if (asked) return asked;
  }
  const open = todos.filter((t) => !t.done);
  return open.find((t) => t.pinned) ?? open[0] ?? null;
}

/** Session N of M: the place in the current run of focus sessions before a long break. */
export function sessionOf(doneToday: number, every: number): { n: number; of: number } {
  const of = Math.max(every, 1);
  return { n: (doneToday % of) + 1, of };
}

export type FocusStep = { id: string; text: string; done: boolean };

const stepsKey = (todoId: string | null) => `dinacharya.focus.steps.${todoId ?? "free"}`;

export function loadSteps(todoId: string | null): FocusStep[] {
  try {
    const raw = localStorage.getItem(stepsKey(todoId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s): s is FocusStep => typeof s?.id === "string" && typeof s?.text === "string") : [];
  } catch {
    return [];
  }
}

export function saveSteps(todoId: string | null, steps: readonly FocusStep[]) {
  try {
    if (steps.length) localStorage.setItem(stepsKey(todoId), JSON.stringify(steps));
    else localStorage.removeItem(stepsKey(todoId));
  } catch {
    // Private mode: steps just won't survive a reload.
  }
}
