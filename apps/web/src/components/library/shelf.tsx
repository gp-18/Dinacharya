"use client";

import { ChevronLeft, ChevronRight, Pencil, Play } from "lucide-react";
import { type ReactNode, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Book } from "@/lib/api";
import { useOrderBooks, useUpdateBook } from "@/lib/api/library";
import { formatDay } from "@/lib/format";
import { HABIT_COLORS } from "@/lib/wellbeing";

type Color = keyof typeof HABIT_COLORS;

const HEIGHTS = ["h-36", "h-40", "h-32", "h-[9.5rem]", "h-[8.5rem]"];

type Props = { next: Book[]; finished: Book[]; onEdit: (book: Book) => void };

/** Up next as book spines (pick one to move or start it), and the latest finished books. */
export function Shelf({ next, finished, onEdit }: Props) {
  const order = useOrderBooks();
  const update = useUpdateBook();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const picked = next.find((b) => b.id === pickedId) ?? next[0] ?? null;
  const at = picked ? next.indexOf(picked) : -1;

  const move = (by: number) => {
    const ids = next.map((b) => b.id);
    const [id] = ids.splice(at, 1);
    ids.splice(at + by, 0, id);
    order.mutate(ids, { onError: (e) => toast(e.message, "error") });
  };

  const start = (book: Book) =>
    update.mutate(
      { id: book.id, body: { status: "reading" } },
      { onSuccess: () => toast(`Started “${book.title}”`), onError: (e) => toast(e.message, "error") },
    );

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="up-next">
      <h2 id="up-next" className="heading text-[25px]">
        Up next
      </h2>
      {next.length === 0 ? (
        <p className="text-sm text-muted">Nothing on the shelf. Add a book as “Up next” to queue it.</p>
      ) : (
        <>
          <div className="flex min-h-40 items-end gap-2 border-b-4 border-border pb-0.5" role="listbox" aria-label="Up next, in order">
            {next.map((b, i) => {
              const color = HABIT_COLORS[b.color as Color] ?? HABIT_COLORS.violet;
              const on = b.id === picked?.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => setPickedId(b.id)}
                  title={b.title}
                  className={`relative flex w-11 shrink-0 justify-center overflow-hidden rounded-t-md border border-border py-3 transition-transform hover:-translate-y-1 ${color.soft} ${
                    HEIGHTS[i % HEIGHTS.length]
                  } ${on ? "-translate-y-1.5 ring-2 ring-ink" : ""}`}
                >
                  <span className={`absolute inset-x-0 top-0 h-2 ${color.bg}`} aria-hidden />
                  <span className="line-clamp-1 rotate-180 text-[12px] font-semibold text-ink [writing-mode:vertical-rl]">{b.title}</span>
                </button>
              );
            })}
          </div>
          {picked && (
            <div className="flex flex-wrap items-center gap-1">
              <p className="min-w-0 flex-1 truncate text-sm text-ink">
                <span className="font-semibold">{picked.title}</span>
                <span className="text-muted"> · {picked.total_pages} p</span>
              </p>
              <IconButton label="Move earlier" disabled={at <= 0 || order.isPending} onClick={() => move(-1)}>
                <ChevronLeft size={18} aria-hidden />
              </IconButton>
              <IconButton label="Move later" disabled={at >= next.length - 1 || order.isPending} onClick={() => move(1)}>
                <ChevronRight size={18} aria-hidden />
              </IconButton>
              <IconButton label={`Edit ${picked.title}`} onClick={() => onEdit(picked)}>
                <Pencil size={16} aria-hidden />
              </IconButton>
              <button type="button" className="btn btn-ghost min-h-11 gap-1.5 md:min-h-9" disabled={update.isPending} onClick={() => start(picked)}>
                <Play size={14} aria-hidden /> Start
              </button>
            </div>
          )}
        </>
      )}

      {finished.length > 0 && (
        <div className="mt-1 border-t border-border pt-3">
          <h3 className="mb-1 text-[13px] font-semibold text-ink">Finished</h3>
          <ul className="flex flex-col">
            {finished.slice(0, 5).map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => onEdit(b)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1 text-left text-sm hover:bg-surface-2 md:min-h-9">
                  <span className="truncate text-ink">{b.title}</span>
                  {b.finished_on && <span className="shrink-0 text-xs text-muted">{formatDay(b.finished_on)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40 md:size-9"
    >
      {children}
    </button>
  );
}
