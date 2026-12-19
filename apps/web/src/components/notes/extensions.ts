import { type Editor, mergeAttributes, Node, type Range, ReactNodeViewRenderer, Extension } from "@tiptap/react";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mention from "@tiptap/extension-mention";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";

import type { Mention as MentionHit } from "@/lib/api";
import { fetchMentions } from "@/lib/api/notes";

import { ImageView } from "./image-view";
import type { MenuItem, MenuStore } from "./suggestion-menu";

/** A tinted box for a key idea (SPEC 3.11). */
const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "aside[data-callout]" }],
  renderHTML: ({ HTMLAttributes }) => ["aside", mergeAttributes(HTMLAttributes, { "data-callout": "", class: "note-callout" }), 0],
});

/** @-links keep what they point at: a page, to-do, goal or person. */
const NoteMention = Mention.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: "page",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-kind"),
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-kind": attrs.kind }),
      },
    };
  },
});

/** Images from the note-images bucket are shown through short-lived signed URLs. */
const NoteImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

type Block = { label: string; key: string; run: (editor: Editor, range: Range) => void };

const chain = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);

export function slashBlocks(pickImage: () => void): Block[] {
  return [
    { label: "Heading", key: "#", run: (e, r) => chain(e, r).setNode("heading", { level: 2 }).run() },
    { label: "Small heading", key: "###", run: (e, r) => chain(e, r).setNode("heading", { level: 3 }).run() },
    { label: "Checklist", key: "[ ]", run: (e, r) => chain(e, r).toggleTaskList().run() },
    { label: "Bulleted list", key: "-", run: (e, r) => chain(e, r).toggleBulletList().run() },
    { label: "Numbered list", key: "1.", run: (e, r) => chain(e, r).toggleOrderedList().run() },
    { label: "Toggle", key: ">", run: (e, r) => chain(e, r).setDetails().run() },
    { label: "Quote", key: '"', run: (e, r) => chain(e, r).toggleBlockquote().run() },
    { label: "Callout", key: "!", run: (e, r) => chain(e, r).wrapIn("callout").run() },
    { label: "Code", key: "```", run: (e, r) => chain(e, r).toggleCodeBlock().run() },
    { label: "Table", key: "⊞", run: (e, r) => chain(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { label: "Divider", key: "---", run: (e, r) => chain(e, r).setHorizontalRule().run() },
    { label: "Link to a task or goal", key: "@", run: (e, r) => chain(e, r).insertContent("@").run() },
    {
      label: "Image",
      key: "img",
      run: (e, r) => {
        chain(e, r).run();
        pickImage();
      },
    },
  ];
}

const SlashCommand = Extension.create<{ store: MenuStore | null; blocks: Block[] }>({
  name: "slashCommand",
  addOptions: () => ({ store: null, blocks: [] }),
  addProseMirrorPlugins() {
    const { store, blocks } = this.options;
    return [
      Suggestion<MenuItem, MenuItem>({
        editor: this.editor,
        char: "/",
        pluginKey: new PluginKey("slashCommand"),
        allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) =>
          blocks
            .filter((b) => b.label.toLowerCase().includes(query.toLowerCase()))
            .map((b) => ({ key: b.label, label: b.label, meta: b.key, value: b })),
        command: ({ editor, range, props }) => (props.value as Block).run(editor, range),
        render: store?.render,
      }),
    ];
  },
});

const KIND_LABEL: Record<MentionHit["kind"], string> = { page: "Page", todo: "To-do", goal: "Goal", person: "Person" };

export function buildExtensions({
  slash,
  mention,
  pickImage,
}: {
  slash: MenuStore;
  mention: MenuStore;
  pickImage: () => void;
}) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, protocols: ["https", "mailto"], HTMLAttributes: { rel: "noopener noreferrer nofollow" } },
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === "heading" ? "Heading" : "Type / for blocks, @ to link a to-do, goal, person or page"),
      showOnlyCurrent: true,
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Details.configure({ persist: true, HTMLAttributes: { class: "note-details" } }),
    DetailsSummary,
    DetailsContent,
    Callout,
    NoteImage.configure({ inline: false, allowBase64: false }),
    NoteMention.configure({
      HTMLAttributes: { class: "note-mention" },
      renderText: ({ node }) => `@${node.attrs.label ?? ""}`,
      renderHTML: ({ options, node }) => ["span", mergeAttributes(options.HTMLAttributes), `@${node.attrs.label ?? ""}`],
      suggestion: {
        char: "@",
        items: async ({ query }: { query: string }): Promise<MenuItem[]> => {
          try {
            const hits = await fetchMentions(query);
            return hits.map((h) => ({ key: `${h.kind}:${h.id}`, label: h.label, meta: h.meta || KIND_LABEL[h.kind], value: h }));
          } catch {
            return [];
          }
        },
        command: ({ editor, range, props }) => {
          const hit = (props as unknown as MenuItem<MentionHit>).value;
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: "mention", attrs: { id: hit.id, label: hit.label, kind: hit.kind } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: mention.render,
      },
    }),
    SlashCommand.configure({ store: slash, blocks: slashBlocks(pickImage) }),
  ];
}

/** Where an @-link goes when clicked. */
export function mentionHref(kind: string, id: string): string {
  if (kind === "page") return `/notes?page=${id}`;
  if (kind === "goal") return "/plans";
  if (kind === "person") return "/money";
  return "/today";
}
