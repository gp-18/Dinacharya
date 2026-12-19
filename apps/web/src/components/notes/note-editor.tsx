"use client";

import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import { getSupabase } from "@/lib/supabase/browser";

import { buildExtensions, mentionHref } from "./extensions";
import { createMenuStore, SuggestionMenu } from "./suggestion-menu";

const SAVE_AFTER_MS = 1500;
const MAX_IMAGE = 5 * 1024 * 1024;

type Props = {
  pageId: string;
  content: JSONContent;
  onSave: (content: JSONContent) => Promise<unknown>;
  onStatus: (status: "saving" | "saved" | "error") => void;
  onHeadings: (doc: JSONContent) => void;
  editable?: boolean;
};

/** The TipTap block editor (SPEC 3.11): "/" blocks, markdown shortcuts, @-links and autosave. */
export function NoteEditor({ pageId, content, onSave, onStatus, onHeadings, editable = true }: Props) {
  const router = useRouter();
  const fileInputId = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<JSONContent | null>(null);
  const saveRef = useRef(onSave);
  const [stores] = useState(() => ({ slash: createMenuStore("Insert a block"), mention: createMenuStore("Link to") }));

  useEffect(() => {
    saveRef.current = onSave;
  }, [onSave]);

  const flush = useMemo(
    () => async () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const doc = pending.current;
      if (!doc) return;
      pending.current = null;
      onStatus("saving");
      try {
        await saveRef.current(doc);
        onStatus("saved");
      } catch (error) {
        pending.current = pending.current ?? doc; // try again with the next change
        onStatus("error");
        toast(error instanceof Error ? error.message : "Couldn't save the page", "error");
      }
    },
    [onStatus],
  );

  const extensions = useMemo(
    () => buildExtensions({ slash: stores.slash, mention: stores.mention, pickImage: () => document.getElementById(fileInputId)?.click() }),
    [stores, fileInputId],
  );

  const editor = useEditor({
    extensions,
    content,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "note-prose", "aria-label": "Page content" },
      handleClick: (_view, _pos, event) => {
        const el = (event.target as HTMLElement).closest<HTMLElement>(".note-mention");
        if (!el) return false;
        const id = el.getAttribute("data-id");
        if (id) router.push(mentionHref(el.getAttribute("data-kind") ?? "page", id));
        return true;
      },
    },
    onCreate: ({ editor }) => onHeadings(editor.getJSON()),
    onUpdate: ({ editor }) => {
      const doc = editor.getJSON();
      pending.current = doc;
      onHeadings(doc);
      onStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
  });

  // Save what's left when leaving the page or closing the tab.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      void flush();
    };
  }, [flush]);

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast("Choose an image", "error");
    if (file.size > MAX_IMAGE) return toast("Images can be up to 5 MB", "error");
    try {
      const supabase = getSupabase();
      const userId = (await supabase.auth.getUser()).data.user?.id;
      if (!userId) throw new Error("Sign in again to add an image");
      const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "png";
      const path = `${userId}/${pageId}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("note-images").upload(path, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      editor?.chain().focus().setImage({ src: `storage:note-images/${path}`, alt: file.name.replace(/\.[^.]+$/, "") }).run();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't add the image", "error");
    }
  };

  return (
    <>
      <EditorContent editor={editor} />
      <SuggestionMenu store={stores.slash} />
      <SuggestionMenu store={stores.mention} />
      <input
        id={fileInputId}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
    </>
  );
}
