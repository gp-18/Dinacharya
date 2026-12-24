/**
 * The offline outbox (SPEC 12): quick add, new money entries, habit ticks and Inbox captures
 * made without a connection wait on this device and are sent, in order, once it's back.
 *
 * Only requests that never reached the API are queued (the browser was offline, or fetch
 * failed before any response), so nothing is saved twice in the normal case.
 */

export type OutboxEntry = {
  id: string;
  method: "post" | "put";
  url: string;
  body: unknown;
  label: string; // what the user sees: "Spent 340 on lunch", "Tick Meditate"
  at: number;
};

export type Draft = Omit<OutboxEntry, "id" | "at">;

/** What a queued call resolves to instead of the API's answer. */
export const QUEUED = { queued: true } as const;
export type Queued = typeof QUEUED;
export const isQueued = (value: unknown): value is Queued =>
  typeof value === "object" && value !== null && (value as { queued?: unknown }).queued === true;

export const OUTBOX_KEY = "dina.outbox";
const MAX_ENTRIES = 200;

type Store = Pick<Storage, "getItem" | "setItem">;

const listeners = new Set<() => void>();
const browserStore = (): Store | null => (typeof window === "undefined" ? null : window.localStorage);

export function readOutbox(store: Store | null = browserStore()): OutboxEntry[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(OUTBOX_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as OutboxEntry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: OutboxEntry[], store: Store | null) {
  store?.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  listeners.forEach((fn) => fn());
}

export function enqueue(draft: Draft, store: Store | null = browserStore(), now = Date.now()): OutboxEntry {
  const entry = { ...draft, id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, at: now };
  write([...readOutbox(store), entry], store);
  return entry;
}

/** For useSyncExternalStore: the outbox changed (here or in another tab). */
export function subscribeOutbox(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === OUTBOX_KEY && fn();
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** A fetch that failed before any answer came back (the API's errors are ApiError, not this). */
export const isNetworkError = (error: unknown): boolean => error instanceof TypeError;

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Run the call; when there's no connection, keep it in the outbox and resolve to QUEUED. */
export async function orQueue<T>(draft: Draft, run: () => Promise<T>, store: Store | null = browserStore()): Promise<T | Queued> {
  if (offline()) {
    enqueue(draft, store);
    return QUEUED;
  }
  try {
    return await run();
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    enqueue(draft, store);
    return QUEUED;
  }
}

/** sent: done; drop: the API said no (shown, then forgotten); retry: try again later. */
export type SendResult = { status: "sent" } | { status: "drop"; message: string } | { status: "retry" };

/** Send everything in order; stop at the first that has to wait. */
export async function flushOutbox(
  send: (entry: OutboxEntry) => Promise<SendResult>,
  store: Store | null = browserStore(),
): Promise<{ sent: number; dropped: { label: string; message: string }[] }> {
  let sent = 0;
  const dropped: { label: string; message: string }[] = [];
  for (const entry of readOutbox(store)) {
    const result = await send(entry);
    if (result.status === "retry") break;
    if (result.status === "sent") sent += 1;
    else dropped.push({ label: entry.label, message: result.message });
    write(
      readOutbox(store).filter((e) => e.id !== entry.id),
      store,
    );
  }
  return { sent, dropped };
}

/** How an answer from the API decides an entry's fate. */
export function resultOf(status: number, message: string): SendResult {
  if (status >= 200 && status < 300) return { status: "sent" };
  // Signed out, too many requests, or a server hiccup: keep it and try again later.
  if (status === 401 || status === 408 || status === 429 || status >= 500) return { status: "retry" };
  return { status: "drop", message };
}
