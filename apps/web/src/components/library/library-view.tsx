"use client";

import { useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Book } from "@/lib/api";
import { useLibraryBoard, useUpdateBook } from "@/lib/api/library";
import { useToday } from "@/lib/use-today";

import { BookForm } from "./book-form";
import { LearningLog, LearningStreak } from "./learning";
import { NoBook, ReadingCard, ReadingMini } from "./reading-card";
import { Shelf } from "./shelf";

/** Library (SPEC 3.13): the current book, the up-next shelf and the learning log. */
export function LibraryView() {
  const today = useToday();
  const board = useLibraryBoard();
  const update = useUpdateBook();
  const [form, setForm] = useState<{ book: Book | null } | null>(null);
  const data = board.data;
  const [main, ...others] = data?.reading ?? [];

  const start = (book: Book) =>
    update.mutate(
      { id: book.id, body: { status: "reading" } },
      { onSuccess: () => toast(`Started “${book.title}”`), onError: (e) => toast(e.message, "error") },
    );

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {data && today && (
            <p className="eyebrow">
              {data.finished_this_year} {data.finished_this_year === 1 ? "book" : "books"} finished in {today.slice(0, 4)} · {data.reading_streak}-day reading
              streak
            </p>
          )}
          <h1 className="heading text-4xl text-ink md:text-[42px]">Library</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setForm({ book: null })}>
          Add a book
        </button>
      </header>

      {board.isError ? (
        <div className="card text-sm text-danger">Couldn’t load the library. {board.error.message}</div>
      ) : !data || !today ? (
        <div className="card h-64 animate-pulse" aria-busy />
      ) : (
        <>
          {main ? (
            <ReadingCard book={main} target={data.pages_target} pace={data.pace} onEdit={() => setForm({ book: main })} />
          ) : (
            <NoBook next={data.up_next} onStart={start} onAdd={() => setForm({ book: null })} />
          )}
          {others.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {others.map((b) => (
                <ReadingMini key={b.id} book={b} onEdit={() => setForm({ book: b })} />
              ))}
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-3">
            <Shelf next={data.up_next} finished={data.finished} onEdit={(book) => setForm({ book })} />
            <LearningStreak board={data} />
            <LearningLog board={data} today={today} />
          </div>
        </>
      )}

      <BookForm book={form?.book ?? null} open={form !== null} onClose={() => setForm(null)} />
    </div>
  );
}
