"use client";

import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { toast } from "@/components/ui/toast";
import type { Backlink } from "@/lib/api";
import { useImportNotion } from "@/lib/api/notes";

type Heading = { level: number; text: string; index: number };

/** Right column: On this page, Linked from, Import from Notion. */
export function PageAside({
  headings,
  backlinks,
  onJump,
  onImported,
}: {
  headings: Heading[] | null;
  backlinks: Backlink[] | null;
  onJump: (index: number) => void;
  onImported: (rootId: string | null) => void;
}) {
  return (
    <aside className="flex flex-col gap-4">
      {headings && (
        <section className="card p-4" aria-labelledby="otp-h">
          <h2 id="otp-h" className="mb-2 text-[13px] font-semibold text-ink">
            On this page
          </h2>
          {headings.length === 0 ? (
            <p className="text-[12px] text-muted">Headings show up here</p>
          ) : (
            <ul className="flex flex-col">
              {headings.map((h) => (
                <li key={h.index} style={{ paddingLeft: (h.level - 2) * 10 }}>
                  <button
                    type="button"
                    onClick={() => onJump(h.index)}
                    className="min-h-8 w-full truncate text-left text-[13px] text-ink-2 hover:text-primary"
                  >
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {backlinks && (
        <section className="card p-4" aria-labelledby="lf-h">
          <h2 id="lf-h" className="mb-2 text-[13px] font-semibold text-ink">
            Linked from
          </h2>
          {backlinks.length === 0 ? (
            <p className="text-[12px] text-muted">No page links here yet. Type @ in another page to link to this one.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {backlinks.map((b) => (
                <li key={b.id}>
                  <Link href={`/notes?page=${b.id}`} className="text-[13px] text-primary underline-offset-2 hover:underline">
                    {b.breadcrumb ? `${b.breadcrumb} · ${b.title}` : b.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <NotionImport onImported={onImported} />
    </aside>
  );
}

function NotionImport({ onImported }: { onImported: (rootId: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const run = useImportNotion();
  return (
    <section className="card p-4" aria-labelledby="ni-h">
      <h2 id="ni-h" className="text-[13px] font-semibold text-ink">
        Import from Notion
      </h2>
      <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">
        Export your workspace from Notion as Markdown &amp; CSV, then choose the zip here. Pages, nesting, checklists and images come
        across.
      </p>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          run.mutate(file, {
            onSuccess: (r) => {
              const skipped = r.skipped_images ? `, ${r.skipped_images} image(s) skipped` : "";
              toast(`Imported ${r.pages} page(s) and ${r.images} image(s)${skipped}`);
              onImported(r.root_id);
            },
            onError: (error) => toast(error.message, "error"),
          });
        }}
      />
      <button type="button" className="btn btn-ghost mt-3 w-full" disabled={run.isPending} onClick={() => input.current?.click()}>
        <FileUp size={15} aria-hidden /> {run.isPending ? "Importing…" : "Choose zip file"}
      </button>
    </section>
  );
}
