"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Send } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { DateField } from "@/components/ui/date-field";
import { toast } from "@/components/ui/toast";
import type { InboxItem, InboxSort } from "@/lib/api";
import { useCaptureInbox, useInbox, useSortInbox } from "@/lib/api/inbox";
import { useToday } from "@/lib/use-today";
import { isQueued } from "@/lib/outbox";

const SOURCE = {
  typed: { label: "Typed", tone: "bg-surface-2 text-ink-2" },
  quick_add: { label: "Quick add", tone: "bg-tint-sand text-ink" },
  telegram: { label: "Telegram", tone: "bg-tint-sky text-blue-ink" },
  focus_note: { label: "Focus note", tone: "bg-tint-lavender text-violet-ink" },
  shared: { label: "Shared", tone: "bg-tint-sage text-green-ink" },
} as const;

const DONE: Record<InboxSort["to"], string> = {
  today: "Added to today",
  day: "Moved to that day",
  note: "Saved as a note",
  expense: "Saved as an expense",
  deleted: "Deleted",
};

/** Inbox (SPEC 3.14): capture now, decide later. Each item goes to a day, a note or an expense. */
export function InboxView() {
  const { data: items, isPending, isError } = useInbox();

  return (
    <>
      <header>
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Capture now, decide later · sorted during Close the day</p>
        <h1 className="heading mt-1 text-4xl text-ink md:text-[42px]">
          Inbox {items?.length ? <span className="text-2xl text-muted">{items.length}</span> : null}
        </h1>
      </header>
      <div>
        <CaptureForm />
        <p className="mt-2 px-1 text-xs text-muted">Also arrives from Telegram, quick add (N) and focus-mode distraction notes.</p>
      </div>
      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load your Inbox. Try reloading.</p>
      ) : isPending ? (
        <div className="card h-40 animate-pulse" aria-hidden />
      ) : items.length === 0 ? (
        <EmptyState icon={Send} title="Inbox zero" floating action={<Link href="/today" className="btn btn-ghost">Back to Today</Link>}>
          Nothing waiting. Anything you capture without a date will land here.
        </EmptyState>
      ) : (
        <section className="card" aria-label="Inbox items">
          <ul>
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <InboxRow key={item.id} item={item} />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}
    </>
  );
}

function InboxRow({ item }: { item: InboxItem }) {
  const today = useToday();
  const sort = useSortInbox();
  const [picking, setPicking] = useState(false);
  const [day, setDay] = useState("");
  const source = SOURCE[item.source];
  const reduce = useReducedMotion();

  const send = (to: InboxSort["to"], date?: string) =>
    sort.mutate(
      { id: item.id, to, date: date ?? null },
      { onSuccess: () => toast(DONE[to]), onError: (error) => toast(error.message, "error") },
    );

  const pick = (e: FormEvent) => {
    e.preventDefault();
    if (day) send("day", day);
  };

  const action = "min-h-11 rounded-full border border-border px-3 text-[12.5px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-50";

  return (
    <motion.li
      layout={!reduce}
      exit={reduce ? undefined : { opacity: 0, x: 40, transition: { duration: 0.25 } }}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border py-3 first:border-t-0"
    >
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="text-[14.5px] font-medium break-words text-ink">{item.text}</p>
        <p className="mt-1 flex items-center gap-2 text-xs text-muted">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${source.tone}`}>{source.label}</span>
          {new Date(item.captured_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </div>
      {picking ? (
        <form onSubmit={pick} className="flex flex-wrap items-center gap-1.5">
          <label>
            <span className="sr-only">Day for “{item.text}”</span>
            <DateField className="field min-h-11" min={today ?? undefined} value={day} onChange={setDay} required />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!day || sort.isPending}>
            Move
          </button>
          <button type="button" className={action} onClick={() => setPicking(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Sort “${item.text}”`}>
          <button type="button" className={action} disabled={sort.isPending} onClick={() => send("today")}>
            Today
          </button>
          <button type="button" className={action} disabled={sort.isPending} onClick={() => setPicking(true)}>
            Pick a day
          </button>
          <button type="button" className={action} disabled={sort.isPending} onClick={() => send("note")}>
            Make a note
          </button>
          <button type="button" className={action} disabled={sort.isPending} onClick={() => send("expense")}>
            Expense
          </button>
          <button type="button" className={`${action} text-danger hover:bg-tint-peach hover:text-danger`} disabled={sort.isPending} onClick={() => send("deleted")}>
            Delete
          </button>
        </div>
      )}
    </motion.li>
  );
}

function CaptureForm() {
  const [text, setText] = useState("");
  const capture = useCaptureInbox();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    capture.mutate(text.trim(), {
      onSuccess: (result) => {
        setText("");
        if (isQueued(result)) toast("Saved offline · it lands here when you’re back online");
      },
      onError: (error) => toast(error.message, "error"),
    });
  };
  return (
    <form onSubmit={submit} className="card flex gap-2 p-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Capture a thought</span>
        <input
          className="field rounded-full border-0 px-4"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Anything on your mind… it lands here"
          maxLength={1000}
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!text.trim() || capture.isPending}>
        Capture
      </button>
    </form>
  );
}
