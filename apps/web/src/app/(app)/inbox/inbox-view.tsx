"use client";

import { Inbox, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { toast } from "@/components/ui/toast";
import { useCaptureInbox, useDiscardInbox, useInbox } from "@/lib/api/inbox";

const SOURCE_LABEL = { typed: "Typed", quick_add: "Quick add", telegram: "Telegram", focus_note: "Focus note" } as const;

/** Inbox (SPEC 3.14), simple for now: capture and delete. Sorting items into days, notes or expenses arrives in phase 11. */
export function InboxView() {
  const { data: items, isPending, isError } = useInbox();
  const discard = useDiscardInbox();

  return (
    <>
      <PageHeader title="Inbox" subtitle="Everything captured without a date lands here." />
      <CaptureForm />
      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your Inbox. Try reloading.</p>
      ) : isPending ? (
        <div className="card h-40 animate-pulse" aria-hidden />
      ) : items.length === 0 ? (
        <EmptyState icon={Inbox} title="Inbox zero">
          Nothing waiting. Anything you capture without a date will show up here.
        </EmptyState>
      ) : (
        <section className="card" aria-label="Inbox items">
          <ul>
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-t border-border py-1.5 first:border-t-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] break-words">{item.text}</p>
                  <p className="text-xs text-muted">
                    {SOURCE_LABEL[item.source]} ·{" "}
                    {new Date(item.captured_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete “${item.text}”`}
                  onClick={() => discard.mutate(item.id, { onError: (error) => toast(error.message, "error") })}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-tint-peach hover:text-danger"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CaptureForm() {
  const [text, setText] = useState("");
  const capture = useCaptureInbox();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    capture.mutate(text.trim(), { onSuccess: () => setText(""), onError: (error) => toast(error.message, "error") });
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Capture a thought</span>
        <input
          className="field rounded-full px-4"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Capture a thought"
          maxLength={1000}
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!text.trim() || capture.isPending}>
        Capture
      </button>
    </form>
  );
}
