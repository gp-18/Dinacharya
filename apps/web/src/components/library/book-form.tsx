"use client";

import { type FormEvent, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Book, BookCreate } from "@/lib/api";
import { useAddBook, useDeleteBook, useUpdateBook } from "@/lib/api/library";
import { HABIT_COLORS } from "@/lib/wellbeing";

type Color = BookCreate["color"] & keyof typeof HABIT_COLORS;
type Status = NonNullable<BookCreate["status"]>;

const STATUSES: { value: Status; label: string }[] = [
  { value: "reading", label: "Reading now" },
  { value: "next", label: "Up next" },
  { value: "done", label: "Finished" },
];

type Props = { book: Book | null; open: boolean; onClose: () => void };

/** Add or edit a book (SPEC 3.13). */
export function BookForm({ book, open, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={book ? "Edit book" : "Add a book"}>
      <Form key={book?.id ?? "new"} book={book} onClose={onClose} />
    </Dialog>
  );
}

function Form({ book, onClose }: { book: Book | null; onClose: () => void }) {
  const add = useAddBook();
  const update = useUpdateBook();
  const remove = useDeleteBook();
  const [title, setTitle] = useState(book?.title ?? "");
  const [author, setAuthor] = useState(book?.author ?? "");
  const [pages, setPages] = useState(book?.total_pages ?? 300);
  const [status, setStatus] = useState<Status>(book?.status ?? "next");
  const [color, setColor] = useState<Color>((book?.color as Color) ?? "violet");
  const pending = add.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { title: title.trim(), author: author.trim(), total_pages: pages, status, color };
    const done = {
      onSuccess: () => {
        toast(book ? "Book saved" : "Book added");
        onClose();
      },
      onError: (error: Error) => toast(error.message, "error"),
    };
    if (book) update.mutate({ id: book.id, body }, done);
    else add.mutate(body, done);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Title">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus data-autofocus />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label="Author (optional)">
          <input className="field" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Pages">
          <input type="number" min={1} max={10000} className="field" value={pages} onChange={(e) => setPages(Number(e.target.value))} required />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Shelf</legend>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={status === s.value}
              onClick={() => setStatus(s.value)}
              className={`chip min-h-10 px-4 ${status === s.value ? "bg-ink text-surface" : "bg-surface-2 text-ink-2"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(HABIT_COLORS) as Color[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={`grid size-11 place-items-center rounded-full ${color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
            >
              <span className={`size-7 rounded-full ${HABIT_COLORS[c].bg}`} />
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap justify-between gap-2 pt-1">
        {book ? (
          <button
            type="button"
            className="btn btn-ghost text-danger"
            onClick={async () =>
              (await confirm({ title: `Delete “${book.title}”?`, body: "Its reading log goes with it.", action: "Delete" })) &&
              remove.mutate(book.id, { onSuccess: onClose, onError: (e) => toast(e.message, "error") })
            }
          >
            Delete
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={pending || !title.trim() || pages < 1}>
          {book ? "Save" : "Add book"}
        </button>
      </div>
    </form>
  );
}
