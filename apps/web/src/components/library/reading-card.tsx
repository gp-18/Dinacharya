"use client";

import { BookOpen, Pencil } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import type { Book } from "@/lib/api";
import { useLogPages, useUpdateBook } from "@/lib/api/library";
import { finishText } from "@/lib/library";
import { HABIT_COLORS } from "@/lib/wellbeing";

type Color = keyof typeof HABIT_COLORS;

/** A book cover drawn in CSS: navy board, a coloured band, the title in the serif face. */
export function Cover({ book, small = false }: { book: Book; small?: boolean }) {
  const band = HABIT_COLORS[book.color as Color]?.bg ?? "bg-violet";
  return (
    <div
      aria-hidden
      className={`relative flex shrink-0 flex-col justify-between overflow-hidden rounded-[6px_14px_14px_6px] bg-navy text-on-navy shadow-md ${
        small ? "h-28 w-20 p-2.5" : "h-44 w-32 p-4 md:h-52 md:w-36"
      }`}
    >
      <span className={`absolute inset-y-0 left-0 w-2 ${band}`} />
      <span className={`heading leading-tight ${small ? "line-clamp-4 text-[13px]" : "line-clamp-5 text-lg"}`}>{book.title}</span>
      {book.author && <span className={`truncate font-semibold tracking-wider uppercase ${small ? "text-[8px]" : "text-[10px]"}`}>{book.author}</span>}
    </div>
  );
}

type Props = { book: Book; target: number; pace: number; onEdit: () => void };

/** The current book (SPEC 3.13): progress, a finish estimate and Log pages. */
export function ReadingCard({ book, target, pace, onEdit }: Props) {
  const log = useLogPages();
  const [custom, setCustom] = useState("");
  const left = Math.max(0, book.total_pages - book.current_page);
  const finish = finishText(book.finish_on);
  const perDay = pace || target;

  const send = (pages: number) => {
    if (!pages) return;
    log.mutate(
      { id: book.id, pages },
      {
        onSuccess: (b) => {
          setCustom("");
          toast(b.status === "done" ? `Finished “${b.title}”` : `Logged ${pages} ${Math.abs(pages) === 1 ? "page" : "pages"}`);
        },
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const submitCustom = (e: FormEvent) => {
    e.preventDefault();
    send(Math.trunc(Number(custom)));
  };

  return (
    <section aria-labelledby={`book-${book.id}`} className="card flex flex-col gap-5 bg-tint-lavender sm:flex-row sm:items-center">
      <Cover book={book} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-violet-ink">Currently reading</p>
          <button type="button" onClick={onEdit} aria-label={`Edit ${book.title}`} className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface/60 hover:text-ink md:size-9">
            <Pencil size={16} aria-hidden />
          </button>
        </div>
        <h2 id={`book-${book.id}`} className="heading -mt-3 text-3xl leading-tight text-ink md:text-[34px]">
          {book.title}
        </h2>
        <Chapter key={`${book.id}-${book.chapter}`} book={book} />
        <div className="mt-1 flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold text-ink">
            Page {book.current_page} of {book.total_pages}
          </span>
          <span className="text-muted">{book.percent}%</span>
        </div>
        <ProgressBar percent={book.percent} fill="bg-violet" label={`${book.title}: ${book.percent}% read`} />
        <p className="text-[13px] text-ink-2">
          {left} {left === 1 ? "page" : "pages"} left{finish ? ` · ${finish} at ${Math.round(perDay)} pages a day` : ""}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary" disabled={log.isPending || target < 1} onClick={() => send(target)}>
            Log {target} pages
          </button>
          <button type="button" className="btn btn-ghost bg-surface" disabled={log.isPending} onClick={() => send(10)}>
            Log 10 pages
          </button>
          <form onSubmit={submitCustom} className="flex items-center gap-1.5">
            <label className="sr-only" htmlFor={`pages-${book.id}`}>
              Pages read
            </label>
            <input
              id={`pages-${book.id}`}
              type="number"
              min={-1000}
              max={1000}
              inputMode="numeric"
              placeholder="Pages"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="field w-24 bg-surface"
            />
            <button type="submit" className="btn btn-ghost bg-surface" disabled={log.isPending || !Number(custom)}>
              Log
            </button>
          </form>
        </div>
        <p className="text-xs text-muted">Logging pages ticks the Read habit on Today</p>
      </div>
    </section>
  );
}

/** The chapter line, edited in place and saved when you leave it. */
function Chapter({ book }: { book: Book }) {
  const update = useUpdateBook();
  const [value, setValue] = useState(book.chapter);
  const save = () => {
    const next = value.trim();
    if (next === book.chapter) return;
    update.mutate({ id: book.id, body: { chapter: next } }, { onError: (e) => toast(e.message, "error") });
  };
  return (
    <label className="-mt-1 flex items-center gap-1.5 text-sm text-ink-2">
      <span className="sr-only">Chapter</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        maxLength={120}
        placeholder="Add the chapter you're on"
        className="min-h-9 w-full max-w-sm rounded-lg bg-transparent px-1 -mx-1 outline-none placeholder:text-muted hover:bg-surface/50 focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-primary"
      />
    </label>
  );
}

/** A second book on the go, shown small under the main one. */
export function ReadingMini({ book, onEdit }: { book: Book; onEdit: () => void }) {
  return (
    <button type="button" onClick={onEdit} className="card flex items-center gap-3 p-3 text-left hover:-translate-y-0.5 transition-transform">
      <Cover book={book} small />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-ink">{book.title}</span>
        <span className="block text-xs text-muted">
          Page {book.current_page} of {book.total_pages} · {book.percent}%
        </span>
      </span>
    </button>
  );
}

/** No book on the go: start one from the shelf or add one. */
export function NoBook({ next, onStart, onAdd }: { next: Book[]; onStart: (book: Book) => void; onAdd: () => void }) {
  return (
    <section className="card flex flex-col items-start gap-3 bg-tint-lavender sm:flex-row sm:items-center">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-surface text-violet">
        <BookOpen size={26} strokeWidth={1.6} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="heading text-2xl text-ink">{next.length ? "Pick your next book" : "No book on the go"}</h2>
        <p className="text-sm text-ink-2">
          {next.length ? "Start one from your up-next shelf and log pages as you read." : "Add the book you're reading and log pages to tick the Read habit."}
        </p>
      </div>
      {next.length ? (
        <button type="button" className="btn btn-primary" onClick={() => onStart(next[0])}>
          Start “{next[0].title}”
        </button>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          Add a book
        </button>
      )}
    </section>
  );
}
