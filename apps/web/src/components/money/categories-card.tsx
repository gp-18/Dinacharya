"use client";

import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { Category } from "@/lib/api";
import { useCreateRule, useDeleteCategory, useDeleteRule, useReorderCategories, useRules, useSaveCategory } from "@/lib/api/money";
import { parseAmount, rupees } from "@/lib/money";

const CHIP = { expense: "bg-tint-peach text-danger", income: "bg-tint-sage text-green-ink" } as const;

/** Categories are mine (SPEC 3.10): add, rename, archive, reorder, a monthly limit, sub-categories. */
export function CategoriesCard({ categories }: { categories: Category[] }) {
  const [editing, setEditing] = useState<Category | null>(null);
  const [adding, setAdding] = useState<Category["kind"] | null>(null);
  return (
    <section className="card" aria-labelledby="cats-heading">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="cats-heading" className="heading text-[25px]">
          Your categories
        </h2>
        <span className="text-xs text-muted">Tap one to rename, set a monthly limit or archive</span>
      </div>
      {(["expense", "income"] as const).map((kind) => {
        const list = categories.filter((c) => c.kind === kind && !c.archived);
        return (
          <div key={kind} className="mt-3">
            <h3 className={`eyebrow mb-1.5 ${kind === "expense" ? "text-danger" : "text-green-ink"}`}>{kind}</h3>
            <div className="flex flex-wrap gap-1.5">
              {list.map((c) => (
                <button key={c.id} type="button" onClick={() => setEditing(c)} className={`chip min-h-9 px-3 ${CHIP[kind]}`}>
                  {c.parent_id ? `↳ ${c.name}` : c.name}
                  {c.monthly_limit !== null && <span className="ml-1 font-normal">· {rupees(c.monthly_limit)}</span>}
                </button>
              ))}
              <button type="button" onClick={() => setAdding(kind)} className="chip min-h-9 bg-surface-2 px-3 text-ink-2 hover:text-ink">
                <Plus size={14} aria-hidden /> Add
              </button>
            </div>
          </div>
        );
      })}
      <ArchivedList categories={categories.filter((c) => c.archived)} onOpen={setEditing} />
      <Dialog open={editing !== null || adding !== null} onClose={() => (setEditing(null), setAdding(null))} title={editing ? `Edit ${editing.name}` : `New ${adding} category`}>
        {(editing || adding) && (
          <CategoryForm
            key={editing?.id ?? adding}
            category={editing}
            kind={editing?.kind ?? adding ?? "expense"}
            categories={categories}
            onDone={() => (setEditing(null), setAdding(null))}
          />
        )}
      </Dialog>
    </section>
  );
}

function ArchivedList({ categories, onOpen }: { categories: Category[]; onOpen: (c: Category) => void }) {
  if (!categories.length) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-[13px] text-muted">{categories.length} archived</summary>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <button key={c.id} type="button" onClick={() => onOpen(c)} className="chip min-h-9 bg-surface-2 px-3 text-muted line-through">
            {c.name}
          </button>
        ))}
      </div>
    </details>
  );
}

function CategoryForm({ category, kind, categories, onDone }: { category: Category | null; kind: Category["kind"]; categories: Category[]; onDone: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [limit, setLimit] = useState(category?.monthly_limit ? String(category.monthly_limit) : "");
  const [parentId, setParentId] = useState(category?.parent_id ?? "");
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const reorder = useReorderCategories();
  const parents = categories.filter((c) => c.kind === kind && !c.parent_id && c.id !== category?.id && !c.archived);
  const siblings = categories.filter((c) => c.kind === kind && !c.archived);
  const limitValue = limit.trim() ? parseAmount(limit) : null;
  const badLimit = limit.trim() !== "" && limitValue === null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { name: name.trim(), monthly_limit: kind === "expense" ? limitValue : null, parent_id: parentId || null };
    save.mutate({ id: category?.id, body: category ? body : { ...body, kind } }, { onSuccess: onDone });
  };

  const move = (by: -1 | 1) => {
    if (!category) return;
    const ids = siblings.map((c) => c.id);
    const i = ids.indexOf(category.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorder.mutate(ids);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus={!category} data-autofocus={!category || undefined} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {kind === "expense" && (
          <Field label="Monthly limit (optional)">
            <input className="field" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="₹ 6,000" aria-invalid={badLimit} />
          </Field>
        )}
        <Field label="Inside (optional)">
          <Select value={parentId} onChange={setParentId}>
            <option value="">Top level</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {category && !category.archived && (
        <div className="flex items-center gap-2 text-sm text-ink-2">
          Order
          <button type="button" className="btn btn-ghost px-3" onClick={() => move(-1)} aria-label="Move earlier">
            <ArrowUp size={16} aria-hidden />
          </button>
          <button type="button" className="btn btn-ghost px-3" onClick={() => move(1)} aria-label="Move later">
            <ArrowDown size={16} aria-hidden />
          </button>
        </div>
      )}
      {category && <RulesFor category={category} />}
      {save.error && <p role="alert" className="text-sm text-danger">{save.error.message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {category && (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => save.mutate({ id: category.id, body: { archived: !category.archived } }, { onSuccess: onDone })}
            >
              {category.archived ? "Unarchive" : "Archive"}
            </button>
            <button
              type="button"
              className="btn px-3 text-danger hover:bg-tint-peach"
              onClick={() => remove.mutate(category.id, { onSuccess: () => (toast(`${category.name} deleted; its entries stay uncategorised`), onDone()) })}
            >
              Delete
            </button>
          </>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !name.trim() || badLimit}>
          {category ? "Save" : "Add category"}
        </button>
      </div>
    </form>
  );
}

/** Merchant words that pick this category on import and quick add ("SWIGGY" → Food). */
function RulesFor({ category }: { category: Category }) {
  const { data: rules } = useRules();
  const create = useCreateRule();
  const remove = useDeleteRule();
  const [text, setText] = useState("");
  const mine = (rules ?? []).filter((r) => r.category_id === category.id);
  const add = () => {
    if (text.trim().length < 2) return;
    create.mutate({ match_text: text.trim(), category_id: category.id }, { onSuccess: () => setText(""), onError: (e) => toast(e.message, "error") });
  };
  return (
    <div className="rounded-[12px] bg-surface-2 p-3">
      <p className="mb-2 text-[13px] text-ink-2">Auto-pick {category.name} when the merchant contains:</p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {mine.map((r) => (
          <button key={r.id} type="button" className="chip min-h-9 bg-surface px-3 text-ink" onClick={() => remove.mutate(r.id)} aria-label={`Remove ${r.match_text}`}>
            {r.match_text} ×
          </button>
        ))}
        {!mine.length && <span className="text-xs text-muted">No words yet.</span>}
      </div>
      <div className="flex gap-2">
        <input
          className="field min-w-0 flex-1"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          placeholder="SWIGGY"
          maxLength={60}
          aria-label="Merchant word"
        />
        <button type="button" className="btn btn-ghost shrink-0" onClick={add} disabled={text.trim().length < 2}>
          Add
        </button>
      </div>
    </div>
  );
}
