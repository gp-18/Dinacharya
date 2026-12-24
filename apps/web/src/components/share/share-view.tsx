"use client";

import { Inbox, Share2, Wallet } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { EntryForm } from "@/components/money/entry-form";
import { toast } from "@/components/ui/toast";
import { useCaptureInbox } from "@/lib/api/inbox";
import { useAccounts, useCategories } from "@/lib/api/money";
import { isQueued } from "@/lib/outbox";
import { parseShared } from "@/lib/share";
import { useToday } from "@/lib/use-today";

/** Share to Dinacharya (SPEC 3.15): a payment becomes an expense preview, anything else an Inbox item. */
export function ShareView() {
  const params = useSearchParams();
  const shared = parseShared({ title: params.get("title"), text: params.get("text"), url: params.get("url") });
  const [asNote, setAsNote] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4">
      <header>
        <p className="eyebrow flex items-center gap-1.5 text-blue-ink">
          <Share2 size={14} aria-hidden /> Shared to Dinacharya
        </p>
        <h1 className="heading mt-1 text-[32px]">
          {shared.kind !== "note" && !asNote ? "Looks like a payment" : "Keep it in your Inbox"}
        </h1>
      </header>
      {!shared.text ? (
        <section className="card">
          <p className="text-sm text-ink-2">Nothing came through. Share some text or a link from another app.</p>
        </section>
      ) : shared.kind !== "note" && !asNote ? (
        <PaymentCard payment={shared} onNote={() => setAsNote(true)} />
      ) : (
        <NoteCard text={shared.text} />
      )}
    </div>
  );
}

function PaymentCard({
  payment,
  onNote,
}: {
  payment: { kind: "expense" | "income"; amount: number; merchant: string; text: string };
  onNote: () => void;
}) {
  const today = useToday();
  const router = useRouter();
  const accounts = useAccounts();
  const categories = useCategories();
  const ready = today && accounts.data && categories.data;

  return (
    <>
      <section className="card">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <Wallet size={16} aria-hidden className="text-primary" /> Check it, pick a category, save
        </h2>
        <blockquote className="mt-2 rounded-[12px] bg-surface-2 px-3 py-2 text-[13px] break-words whitespace-pre-wrap text-ink-2">
          {payment.text}
        </blockquote>
        <div className="mt-4">
          {ready ? (
            <EntryForm
              accounts={accounts.data}
              categories={categories.data}
              today={today}
              initial={{ kind: payment.kind, amount: payment.amount, merchant: payment.merchant }}
              onDone={() => router.replace("/money")}
            />
          ) : accounts.isError ? (
            <p className="text-sm text-danger">Couldn’t load your accounts. Try again when you’re online.</p>
          ) : (
            <div className="h-48 animate-pulse rounded-[16px] bg-surface-2" aria-hidden />
          )}
        </div>
      </section>
      <button type="button" className="btn btn-ghost self-start" onClick={onNote}>
        <Inbox size={15} aria-hidden /> Not a payment? Save it to the Inbox
      </button>
    </>
  );
}

function NoteCard({ text: sharedText }: { text: string }) {
  const [text, setText] = useState(sharedText);
  const capture = useCaptureInbox("shared");
  const router = useRouter();

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || capture.isPending) return;
    capture.mutate(text.trim(), {
      onSuccess: (result) => {
        toast(isQueued(result) ? "Saved offline · it lands in your Inbox when you’re back online" : "Saved to your Inbox");
        router.replace("/inbox");
      },
      onError: (error) => toast(error.message, "error"),
    });
  };

  return (
    <form onSubmit={save} className="card flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">Sort it later from the Inbox: to Today, a day, a note or an expense.</span>
        <textarea className="field min-h-32 py-2.5" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
      </label>
      <button type="submit" className="btn btn-primary self-end" disabled={!text.trim() || capture.isPending}>
        {capture.isPending ? "Saving…" : "Save to Inbox"}
      </button>
    </form>
  );
}
