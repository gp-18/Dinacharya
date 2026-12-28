"use client";

import type { JSONContent } from "@tiptap/react";
import { ArrowLeft, Download, History, NotebookPen, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { Page, PageNode, TemplateKey } from "@/lib/api";
import { exportPage, useCreatePage, useMovePage, useNoteTree, usePage, useRestorePage, useSavePage, useTrashPage } from "@/lib/api/notes";
import { ancestors, descendants, editedAgo, outline, parseTags } from "@/lib/notes";
import { useQueryParams } from "@/lib/use-query-params";

import { HistoryDialog } from "./history-dialog";
import { NoteEditor } from "./note-editor";
import { PageAside } from "./page-aside";
import { PageTree } from "./page-tree";

/** Notes (SPEC 3.11): tree on the left, the page in the middle, outline and links on the right. */
export function NotesView() {
  const [params, setParams] = useQueryParams();
  const current = params.get("page");
  const tree = useNoteTree();
  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  const create = useCreatePage();
  // Pages the user opened or closed; otherwise the current page's ancestors are open.
  const [toggled, setToggled] = useState<Map<string, boolean>>(new Map());
  const [headings, setHeadings] = useState<ReturnType<typeof outline> | null>(null);

  const openPage = useCallback((id: string | null) => setParams({ page: id }), [setParams]);

  const open = useMemo(() => {
    const set = new Set(current ? ancestors(nodes, current) : []);
    for (const [id, isOpen] of toggled) {
      if (isOpen) set.add(id);
      else set.delete(id);
    }
    return set;
  }, [current, nodes, toggled]);

  const newPage = (template?: TemplateKey, parent_id: string | null = null) =>
    create.mutate(
      { template: template ?? null, parent_id },
      { onSuccess: (page) => openPage(page.id), onError: (e) => toast(e.message, "error") },
    );

  const jump = (index: number) => {
    const all = [...document.querySelectorAll<HTMLElement>(".note-prose h1, .note-prose h2, .note-prose h3")].filter((h) =>
      h.textContent?.trim(),
    );
    all[index]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_240px]">
      <div className={current ? "hidden md:block" : ""}>
        <h1 className="heading mb-3 text-4xl md:hidden">Notes</h1>
        <PageTree
          nodes={nodes}
          current={current}
          open={open}
          onToggle={(id) => setToggled((prev) => new Map(prev).set(id, !open.has(id)))}
          onOpen={openPage}
          onNew={(t) => newPage(t)}
        />
      </div>

      <div className={current ? "" : "hidden md:block"}>
        {current ? (
          <PagePane key={current} id={current} nodes={nodes} onBack={() => openPage(null)} onHeadings={setHeadings} onNewChild={(id) => newPage(undefined, id)} />
        ) : (
          <EmptyState
            icon={NotebookPen}
            title={nodes.length ? "Pick a page on the left" : "Your first page"}
            action={
              <button type="button" className="btn btn-primary" onClick={() => newPage()}>
                New page
              </button>
            }
          >
            {nodes.length ? "Or start a new one from a template." : "Write anything: study notes, plans, ideas. Type / for blocks."}
          </EmptyState>
        )}
      </div>

      <div className="hidden xl:block">
        <PageAsideFor id={current} headings={current ? headings : null} onJump={jump} onImported={openPage} />
      </div>
    </div>
  );
}

function PageAsideFor({
  id,
  headings,
  onJump,
  onImported,
}: {
  id: string | null;
  headings: ReturnType<typeof outline> | null;
  onJump: (i: number) => void;
  onImported: (id: string | null) => void;
}) {
  const page = usePage(id);
  return <PageAside headings={headings} backlinks={id ? (page.data?.backlinks ?? []) : null} onJump={onJump} onImported={onImported} />;
}

type Status = "saving" | "saved" | "error" | null;

function PagePane({
  id,
  nodes,
  onBack,
  onHeadings,
  onNewChild,
}: {
  id: string;
  nodes: PageNode[];
  onBack: () => void;
  onHeadings: (h: ReturnType<typeof outline>) => void;
  onNewChild: (id: string) => void;
}) {
  const page = usePage(id);
  const save = useSavePage();
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState<Status>(null);

  if (page.isPending) return <div className="card h-96 animate-pulse" aria-busy />;
  if (page.isError || !page.data)
    return (
      <EmptyState
        icon={NotebookPen}
        title="This page isn't here"
        action={
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            Back to pages
          </button>
        }
      >
        It may have been deleted.
      </EmptyState>
    );

  const data = page.data;
  const saveBody = (body: Parameters<typeof save.mutateAsync>[0]["body"]) => save.mutateAsync({ id, body });

  return (
    <article className="card flex min-h-[70vh] flex-col gap-4 p-5 md:p-8">
      <PageHeader page={data} nodes={nodes} status={status} onBack={onBack} onSave={saveBody} onRestored={() => setRevision((r) => r + 1)} onNewChild={() => onNewChild(id)} />
      <NoteEditor
        key={revision}
        pageId={id}
        content={data.content as JSONContent}
        editable={!data.trashed}
        onSave={(content) => saveBody({ content: content as Page["content"] })}
        onStatus={setStatus}
        onHeadings={(doc) => onHeadings(outline(doc))}
      />
    </article>
  );
}

function PageHeader({
  page,
  nodes,
  status,
  onBack,
  onSave,
  onRestored,
  onNewChild,
}: {
  page: Page;
  nodes: PageNode[];
  status: Status;
  onBack: () => void;
  onSave: (body: Parameters<ReturnType<typeof useSavePage>["mutateAsync"]>[0]["body"]) => Promise<Page>;
  onRestored: () => void;
  onNewChild: () => void;
}) {
  const [title, setTitle] = useState(page.title);
  const [tagText, setTagText] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trash = useTrashPage();
  const restore = useRestorePage();
  const move = useMovePage();

  const saveTitle = (value: string) => {
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(() => void onSave({ title: value }).catch((e: Error) => toast(e.message, "error")), 800);
  };

  const blocked = descendants(nodes, page.id);
  const parents = nodes.filter((n) => !n.trashed && n.id !== page.id && !blocked.has(n.id));

  return (
    <header className="flex flex-col gap-2">
      {page.trashed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tint-peach px-3 py-2 text-[13px] text-ink">
          This page is in the trash.
          <button type="button" className="btn btn-ghost" onClick={() => restore.mutate(page.id)}>
            Restore
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-[12px] text-muted">
          <button type="button" onClick={onBack} className="flex min-h-9 items-center gap-1 md:hidden" aria-label="All pages">
            <ArrowLeft size={14} aria-hidden />
          </button>
          <Link href="/notes" className="hover:text-ink">
            Notes
          </Link>
          {page.breadcrumbs.map((c) => (
            <span key={c.id} className="flex min-w-0 items-center gap-1">
              <span aria-hidden>/</span>
              <Link href={`/notes?page=${c.id}`} className="truncate hover:text-ink">
                {c.title}
              </Link>
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-0.5">
          <IconButton
            label={page.favourite ? "Remove from favourites" : "Add to favourites"}
            pressed={page.favourite}
            onClick={() => void onSave({ favourite: !page.favourite })}
          >
            <Star size={16} aria-hidden className={page.favourite ? "fill-amber text-amber" : ""} />
          </IconButton>
          <IconButton label="Version history" onClick={() => setHistory(true)}>
            <History size={16} aria-hidden />
          </IconButton>
          <IconButton label="Export as Markdown" onClick={() => void exportPage(page.id, page.title).catch((e: Error) => toast(e.message, "error"))}>
            <Download size={16} aria-hidden />
          </IconButton>
          {!page.trashed && (
            <IconButton
              label="Move to trash"
              onClick={() =>
                trash.mutate(page.id, {
                  onSuccess: () => {
                    toast("Moved to the trash");
                    onBack();
                  },
                })
              }
            >
              <Trash2 size={16} aria-hidden />
            </IconButton>
          )}
        </div>
      </div>

      <label className="sr-only" htmlFor="page-title">
        Title
      </label>
      <input
        id="page-title"
        value={title}
        readOnly={page.trashed}
        maxLength={200}
        onChange={(e) => {
          setTitle(e.target.value);
          saveTitle(e.target.value);
        }}
        placeholder="Untitled"
        className="heading w-full bg-transparent text-4xl text-ink outline-none placeholder:text-muted md:text-[42px]"
      />

      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        {tagText === null ? (
          <>
            {page.tags.map((t) => (
              <span key={t} className="chip bg-tint-sky text-blue-ink">
                #{t}
              </span>
            ))}
            {!page.trashed && (
              <button type="button" onClick={() => setTagText(page.tags.map((t) => `#${t}`).join(", "))} className="chip min-h-8 text-muted hover:text-ink">
                {page.tags.length ? "Edit tags" : "+ Tag"}
              </button>
            )}
          </>
        ) : (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave({ tags: parseTags(tagText) }).then(() => setTagText(null));
            }}
          >
            <label htmlFor="page-tags" className="sr-only">
              Tags
            </label>
            <input
              id="page-tags"
              autoFocus
              value={tagText}
              onChange={(e) => setTagText(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setTagText(null)}
              placeholder="#prep, #system-design"
              className="field h-9 w-56 text-[12px]"
            />
            <button type="submit" className="btn btn-ghost min-h-9">
              Save
            </button>
          </form>
        )}
        <span className="text-muted">
          Edited {editedAgo(page.updated_at)}
          {status === "saving" ? " · Saving…" : status === "error" ? " · Not saved" : status === "saved" ? " · Saved" : ""}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <label htmlFor="page-parent" className="sr-only">
            Move to
          </label>
          <Select
            id="page-parent"
            value={page.parent_id ?? ""}
            disabled={page.trashed}
            onChange={(v) =>
              move.mutate(
                { id: page.id, parent_id: v || null, index: 10_000 },
                { onError: (error) => toast(error.message, "error") },
              )
            }
            className="field h-9 max-w-40 text-[12px]"
          >
            <option value="">Top level</option>
            {parents.map((n) => (
              <option key={n.id} value={n.id}>
                Inside: {n.title || "Untitled"}
              </option>
            ))}
          </Select>
          {!page.trashed && (
            <button type="button" onClick={onNewChild} className="btn btn-ghost min-h-9 text-[12px]">
              + Sub-page
            </button>
          )}
        </span>
      </div>
      <HistoryDialog pageId={page.id} open={history} onClose={() => setHistory(false)} onRestored={onRestored} />
    </header>
  );

}

function IconButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink md:size-9"
    >
      {children}
    </button>
  );
}
