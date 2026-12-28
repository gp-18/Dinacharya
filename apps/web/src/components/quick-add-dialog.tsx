"use client";

import { Mic, Square } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { useQuickAdd, useQuickAddPreview } from "@/lib/api/quick-add";
import { isQueued } from "@/lib/outbox";
import { summarise } from "@/lib/quick-add";
import { useSpeech } from "@/lib/speech";
import { useDebounced } from "@/lib/use-debounced";
import { useToday } from "@/lib/use-today";

const EXAMPLES = ["Call Rahul 7pm", "Gym every Mon Wed Fri 7am", "Mom's birthday 22 Dec", "Note: rate limiter ideas"];

/** Quick add (SPEC 3.6): type a plain sentence, see what it becomes, then save. */
export function QuickAddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Quick add">
      <QuickAddForm onDone={onClose} />
    </Dialog>
  );
}

function QuickAddForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const today = useToday();
  const speech = useSpeech(setText, (message) => toast(message, "error"));
  const debounced = useDebounced(text);
  const preview = useQuickAddPreview(debounced);
  const save = useQuickAdd();
  const summary = text.trim() && preview.data && today ? summarise(preview.data, today) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || save.isPending) return;
    save.mutate(text.trim(), {
      onSuccess: (result) => {
        toast(
          isQueued(result)
            ? "Saved offline · it’s added when you’re back online"
            : result.saved_as === "todo"
              ? "Added to your to-dos"
              : "Saved to your Inbox",
        );
        onDone();
      },
      onError: (error) => toast(error.message, "error"),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="quick-add-text" className="text-sm font-medium text-ink-2">
          What’s on your mind?
        </label>
        <span className="flex items-center gap-2">
          <input
            id="quick-add-text"
            className="field min-w-0 flex-1"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={speech.listening ? "Listening…" : "Call Rahul 7pm"}
            maxLength={1000}
            autoFocus data-autofocus
            autoComplete="off"
          />
          {speech.supported && (
            <button
              type="button"
              onClick={speech.listening ? speech.stop : speech.start}
              aria-pressed={speech.listening}
              aria-label={speech.listening ? "Stop listening" : "Say it instead"}
              title={speech.listening ? "Stop listening" : "Say it instead"}
              className={`grid size-11 shrink-0 place-items-center rounded-full ${
                speech.listening ? "animate-pulse bg-primary text-on-primary motion-reduce:animate-none" : "bg-surface-2 text-ink-2 hover:text-ink"
              }`}
            >
              {speech.listening ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}
            </button>
          )}
        </span>
      </div>

      <div aria-live="polite" className="min-h-[92px] rounded-[16px] bg-surface-2 p-4">
        {summary ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-tint-lavender text-violet-ink">{summary.kind}</span>
              <span className="font-semibold">{preview.data?.title || text.trim()}</span>
            </div>
            {summary.details.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5 text-xs text-ink-2">
                {summary.details.map((d) => (
                  <li key={d} className="rounded-full border border-border bg-surface px-2.5 py-0.5">
                    {d}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">{summary.destination}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-2">Type {speech.supported ? "or say " : ""}a sentence. You’ll see what it becomes before saving.</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => setText(example)}
                    className="min-h-8 rounded-full border border-border bg-surface px-3 text-xs text-ink-2 hover:text-ink"
                  >
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="hidden text-xs text-muted sm:inline">
          Press <kbd className="font-semibold">N</kbd> anywhere to open this
        </span>
        <button type="submit" className="btn btn-primary ml-auto" disabled={!text.trim() || save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
