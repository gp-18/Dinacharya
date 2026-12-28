"use client";

import { X } from "lucide-react";
import { type FormEvent, useState } from "react";

import { toast } from "@/components/ui/toast";
import { useCaptureInbox } from "@/lib/api/inbox";
import { type FocusStep, loadSteps, saveSteps } from "@/lib/focus";
import { isQueued } from "@/lib/outbox";

const panel = "rounded-[20px] border border-nav-border bg-nav-active p-4";
const input =
  "min-h-11 min-w-0 flex-1 rounded-full border border-nav-border bg-navy px-4 text-[13.5px] text-on-navy placeholder:text-nav-muted";

/** The step checklist for this block, kept on this device per to-do. Remount (key) per to-do. */
export function StepsCard({ todoId }: { todoId: string | null }) {
  const [steps, setSteps] = useState<FocusStep[]>(() => loadSteps(todoId));
  const [text, setText] = useState("");
  const update = (next: FocusStep[]) => {
    setSteps(next);
    saveSteps(todoId, next);
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    update([...steps, { id: crypto.randomUUID(), text: text.trim(), done: false }]);
    setText("");
  };

  return (
    <section className={panel} aria-labelledby="steps-h">
      <h2 id="steps-h" className="text-[13.5px] font-semibold">
        Steps for this block
      </h2>
      {steps.length > 0 && (
        <ul className="mt-2">
          {steps.map((s) => (
            <li key={s.id} className="flex items-center gap-1 border-t border-nav-border first:border-t-0">
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-[13.5px]">
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={() => update(steps.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}
                  className="size-4 [--check:var(--on-navy-green)]"
                />
                <span className={s.done ? "text-nav-muted line-through" : ""}>{s.text}</span>
              </label>
              <button
                type="button"
                aria-label={`Remove “${s.text}”`}
                onClick={() => update(steps.filter((x) => x.id !== s.id))}
                className="grid size-11 shrink-0 place-items-center rounded-full text-nav-muted hover:bg-navy hover:text-on-navy"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-2 flex gap-2">
        <label className="flex min-w-0 flex-1">
          <span className="sr-only">Add a step</span>
          <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a step" maxLength={200} />
        </label>
        <button type="submit" className="btn border-nav-border bg-transparent px-4 text-on-navy hover:bg-navy" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

/** Park a stray thought in the Inbox without leaving focus. */
export function DistractionNotes() {
  const capture = useCaptureInbox("focus_note");
  const [text, setText] = useState("");
  const [parked, setParked] = useState<{ id: string; text: string }[]>([]);
  const park = (e: FormEvent) => {
    e.preventDefault();
    const note = text.trim();
    if (!note) return;
    capture.mutate(note, {
      onSuccess: (item) => {
        const parkedItem = isQueued(item) ? { id: `offline-${Date.now()}`, text: note } : { id: item.id, text: item.text };
        setParked((list) => [parkedItem, ...list]);
        setText("");
      },
      onError: (error) => toast(error.message, "error"),
    });
  };

  return (
    <section className={panel} aria-labelledby="notes-h">
      <h2 id="notes-h" className="text-[13.5px] font-semibold">
        Distraction notes
      </h2>
      <p className="mt-1 text-[12.5px] text-nav-muted">A thought popped up? Write it here and keep going. It waits in your Inbox.</p>
      <form onSubmit={park} className="mt-3 flex gap-2">
        <label className="flex min-w-0 flex-1">
          <span className="sr-only">Distraction note</span>
          <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. reply to Rahul" maxLength={1000} />
        </label>
        <button type="submit" className="btn bg-on-navy-amber px-4 text-navy" disabled={!text.trim() || capture.isPending}>
          Park it
        </button>
      </form>
      {parked.length > 0 && (
        <ul className="mt-2" aria-live="polite">
          {parked.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 border-t border-nav-border py-2.5 text-[13px] first:border-t-0">
              <span className="min-w-0 break-words">{p.text}</span>
              <span className="shrink-0 text-[11.5px] text-on-navy-green">In Inbox</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
