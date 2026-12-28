"use client";

import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ChevronRight, FileText, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { confirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import type { PageNode, TemplateKey } from "@/lib/api";
import { useDeletePage, useEmptyTrash, useMovePage, useNoteSearch, useRestorePage } from "@/lib/api/notes";
import { type Drop, dropTarget, dropZone, flattenTree, snippetParts, type TreeRow } from "@/lib/notes";
import { useDebounced } from "@/lib/use-debounced";

export const TEMPLATES: { key: TemplateKey; label: string }[] = [
  { key: "meeting", label: "Meeting notes" },
  { key: "study", label: "Study notes" },
  { key: "trip", label: "Trip plan" },
  { key: "reading", label: "Reading notes" },
];

type Props = {
  nodes: PageNode[];
  current: string | null;
  open: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onNew: (template?: TemplateKey) => void;
};

/** Left column of Notes: search, favourites, the page tree and templates (SPEC 3.11). */
export function PageTree({ nodes, current, open, onToggle, onOpen, onNew }: Props) {
  const [query, setQuery] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const search = useNoteSearch(useDebounced(query.trim(), 200));
  const favourites = nodes.filter((n) => n.favourite && !n.trashed);
  const trashed = nodes.filter((n) => n.trashed);
  const rows = useMemo(() => flattenTree(nodes, open), [nodes, open]);

  return (
    <nav aria-label="Pages" className="card flex flex-col gap-4 p-3">
      <label className="relative block">
        <span className="sr-only">Search notes</span>
        <Search size={15} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes"
          className="field h-10 w-full pl-9 text-[13px]"
        />
      </label>

      {query.trim() ? (
        <section aria-label="Search results" className="flex flex-col gap-1">
          {(search.data ?? []).length === 0 && !search.isFetching && <p className="px-2 text-[13px] text-muted">No pages match</p>}
          {search.data?.map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => onOpen(hit.id)}
              className="rounded-lg px-2 py-2 text-left hover:bg-surface-2"
            >
              <span className="block truncate text-[13px] font-medium text-ink">{hit.title}</span>
              <span className="line-clamp-2 text-[12px] text-ink-2">
                {snippetParts(hit.snippet).map((p, i) =>
                  p.hit ? (
                    <mark key={i} className="rounded bg-tint-sand px-0.5 text-ink">
                      {p.text}
                    </mark>
                  ) : (
                    <span key={i}>{p.text}</span>
                  ),
                )}
              </span>
            </button>
          ))}
        </section>
      ) : (
        <>
          {favourites.length > 0 && (
            <section aria-labelledby="fav-h">
              <h2 id="fav-h" className="eyebrow mb-1 px-2">
                Favourites
              </h2>
              {favourites.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onOpen(n.id)}
                  aria-current={n.id === current ? "page" : undefined}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${
                    n.id === current ? "bg-tint-sky font-medium text-blue-ink" : "text-ink-2 hover:bg-surface-2"
                  }`}
                >
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
                  <span className="truncate">{n.title || "Untitled"}</span>
                </button>
              ))}
            </section>
          )}

          <section aria-labelledby="all-h">
            <h2 id="all-h" className="eyebrow mb-1 px-2">
              All pages
            </h2>
            {rows.length === 0 ? (
              <p className="px-2 text-[13px] text-muted">No pages yet</p>
            ) : (
              <Tree nodes={nodes} rows={rows} current={current} open={open} onToggle={onToggle} onOpen={onOpen} />
            )}
            <button
              type="button"
              onClick={() => onNew()}
              className="mt-2 flex min-h-10 w-full items-center gap-2 rounded-lg border border-border px-3 text-[13px] text-ink-2 hover:bg-surface-2 hover:text-ink"
            >
              <Plus size={14} aria-hidden /> New page
            </button>
          </section>

          <section aria-labelledby="tpl-h">
            <h2 id="tpl-h" className="eyebrow mb-1.5 px-2">
              Templates
            </h2>
            <div className="flex flex-wrap gap-1.5 px-1">
              {TEMPLATES.map((t) => (
                <button key={t.key} type="button" onClick={() => onNew(t.key)} className="chip min-h-8 bg-tint-sky text-blue-ink">
                  {t.label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <button
              type="button"
              aria-expanded={showTrash}
              onClick={() => setShowTrash((v) => !v)}
              className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-[13px] text-muted hover:bg-surface-2 hover:text-ink"
            >
              <Trash2 size={14} aria-hidden /> Trash {trashed.length > 0 && `(${trashed.length})`}
            </button>
            {showTrash && <TrashList pages={trashed} onOpen={onOpen} />}
          </section>
        </>
      )}
    </nav>
  );
}

function Tree({
  nodes,
  rows,
  current,
  open,
  onToggle,
  onOpen,
}: Omit<Props, "onNew"> & { rows: TreeRow[] }) {
  const move = useMovePage();
  const [over, setOver] = useState<{ id: string; zone: Drop } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const zoneFor = (e: DragMoveEvent | DragEndEvent): { id: string; zone: Drop } | null => {
    if (!e.over || e.over.id === e.active.id) return null;
    const pointer = e.activatorEvent instanceof PointerEvent ? e.activatorEvent.clientY + e.delta.y : null;
    if (pointer === null) return null;
    return { id: String(e.over.id), zone: dropZone(pointer, e.over.rect.top, e.over.rect.height) };
  };

  const onDragEnd = (e: DragEndEvent) => {
    setOver(null);
    const target = zoneFor(e);
    const dragged = String(e.active.id);
    const node = nodes.find((n) => n.id === target?.id);
    if (!target || !node) return;
    move.mutate(
      { id: dragged, ...dropTarget(nodes, node, target.zone, dragged) },
      { onError: (error) => toast(error.message, "error") },
    );
    if (target.zone === "inside" && !open.has(node.id)) onToggle(node.id);
  };

  return (
    <DndContext sensors={sensors} onDragMove={(e) => setOver(zoneFor(e))} onDragEnd={onDragEnd} onDragCancel={() => setOver(null)}>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <TreeItem
            key={row.id}
            row={row}
            current={row.id === current}
            open={open.has(row.id)}
            drop={over?.id === row.id ? over.zone : null}
            onToggle={() => onToggle(row.id)}
            onOpen={() => onOpen(row.id)}
          />
        ))}
      </ul>
    </DndContext>
  );
}

function TreeItem({
  row,
  current,
  open,
  drop,
  onToggle,
  onOpen,
}: {
  row: TreeRow;
  current: boolean;
  open: boolean;
  drop: Drop | null;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const drag = useDraggable({ id: row.id });
  const dropRef = useDroppable({ id: row.id });
  const ref = (el: HTMLLIElement | null) => {
    drag.setNodeRef(el);
    dropRef.setNodeRef(el);
  };
  const line = drop === "before" ? "shadow-[inset_0_2px_0_var(--primary)]" : drop === "after" ? "shadow-[inset_0_-2px_0_var(--primary)]" : "";

  return (
    <li ref={ref} className={`rounded-lg ${line} ${drop === "inside" ? "bg-tint-sky" : ""} ${drag.isDragging ? "opacity-40" : ""}`}>
      <div className="flex items-center" style={{ paddingLeft: row.depth * 14 }}>
        {row.childCount > 0 ? (
          <button
            type="button"
            onClick={onToggle}
            aria-label={`${open ? "Collapse" : "Expand"} ${row.title || "Untitled"}`}
            aria-expanded={open}
            className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:text-ink"
          >
            <ChevronRight size={14} aria-hidden className={`transition-transform ${open ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <span className="size-8 shrink-0" />
        )}
        <button
          type="button"
          {...drag.listeners}
          {...drag.attributes}
          role="link"
          onClick={onOpen}
          aria-current={current ? "page" : undefined}
          className={`flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-left text-[13px] ${
            current ? "bg-tint-sky font-medium text-blue-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
          }`}
        >
          {row.icon ? <span aria-hidden>{row.icon}</span> : <FileText size={14} aria-hidden className="shrink-0" />}
          <span className="truncate">{row.title || "Untitled"}</span>
          {row.childCount > 0 && <span className="ml-auto pr-1 font-mono text-[11px] text-muted">{row.childCount}</span>}
        </button>
      </div>
    </li>
  );
}

function TrashList({ pages, onOpen }: { pages: PageNode[]; onOpen: (id: string) => void }) {
  const restore = useRestorePage();
  const remove = useDeletePage();
  const empty = useEmptyTrash();
  const ids = new Set(pages.map((p) => p.id));
  const tops = pages.filter((p) => !p.parent_id || !ids.has(p.parent_id));
  if (!tops.length) return <p className="px-2 py-1 text-[12px] text-muted">The trash is empty</p>;
  return (
    <div className="mt-1 flex flex-col gap-0.5">
      {tops.map((p) => (
        <div key={p.id} className="flex items-center gap-1 pl-2">
          <button type="button" onClick={() => onOpen(p.id)} className="min-h-9 min-w-0 flex-1 truncate text-left text-[13px] text-ink-2">
            {p.title || "Untitled"}
          </button>
          <button
            type="button"
            aria-label={`Restore ${p.title || "Untitled"}`}
            onClick={() => restore.mutate(p.id)}
            className="grid size-9 place-items-center rounded-md text-muted hover:text-ink"
          >
            <RotateCcw size={14} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={`Delete ${p.title || "Untitled"} for good`}
            onClick={async () => (await confirm({ title: "Delete this page for good?", body: "Its sub-pages go with it. This can’t be undone.", action: "Delete" })) && remove.mutate(p.id)}
            className="grid size-9 place-items-center rounded-md text-muted hover:text-danger"
          >
            <Trash2 size={14} aria-hidden />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={async () => (await confirm({ title: "Empty the trash?", body: "Every page in it is deleted for good.", action: "Empty trash" })) && empty.mutate()}
        className="mt-1 min-h-9 rounded-lg px-2 text-left text-[12px] text-danger hover:bg-surface-2"
      >
        Empty trash
      </button>
    </div>
  );
}

