"use client";

import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Account, Category, Entry } from "@/lib/api";
import { useDeleteEntry, useSaveCategory, useSaveEntry } from "@/lib/api/money";
import type { IsoDate } from "@/lib/format";
import { parseAmount, rupees } from "@/lib/money";

import { ReceiptField } from "./receipt-field";
import { isQueued } from "@/lib/outbox";

type Kind = Entry["kind"];

const KINDS: { kind: Kind; label: string; on: string }[] = [
  { kind: "expense", label: "Expense", on: "bg-coral text-on-primary" },
  { kind: "income", label: "Income", on: "bg-green text-on-primary" },
  { kind: "transfer", label: "Transfer", on: "bg-primary text-on-primary" },
];

const SAVE_STYLE: Record<Kind, string> = {
  expense: "bg-coral text-on-primary hover:brightness-95",
  income: "bg-green text-on-primary hover:brightness-95",
  transfer: "btn-primary",
};

type Props = {
  accounts: Account[];
  categories: Category[];
  today: IsoDate;
  entry?: Entry | null;
  /** A new entry's starting values (shared from a payment message). */
  initial?: { kind: "expense" | "income"; amount: number; merchant: string };
  onDone?: () => void;
};

/** Add an entry in three taps (SPEC 3.10): kind, amount, category. Also edits one. */
export function EntryForm({ accounts, categories, today, entry = null, initial, onDone }: Props) {
  const open = accounts.filter((a) => !a.archived);
  const [kind, setKind] = useState<Kind>(entry?.kind ?? initial?.kind ?? "expense");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : initial ? String(initial.amount) : "");
  const [accountId, setAccountId] = useState(entry?.account_id ?? open[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(entry?.to_account_id ?? open.find((a) => a.kind === "cash")?.id ?? open[1]?.id ?? "");
  const [date, setDate] = useState(entry?.date ?? today);
  const [categoryId, setCategoryId] = useState<string | null>(entry?.category_id ?? null);
  const [merchant, setMerchant] = useState(entry?.merchant ?? initial?.merchant ?? "");
  const [newCategory, setNewCategory] = useState("");
  const save = useSaveEntry();
  const remove = useDeleteEntry();
  const addCategory = useSaveCategory();

  const value = parseAmount(amount);
  const shown = categories.filter((c) => c.kind === kind && !c.archived);
  const transfer = kind === "transfer";
  const ready = value !== null && accountId && (!transfer || (toAccountId && toAccountId !== accountId));

  const pickKind = (next: Kind) => {
    setKind(next);
    setCategoryId(null);
  };

  const createCategory = () => {
    const name = newCategory.trim();
    if (!name || transfer) return;
    addCategory.mutate(
      { body: { name, kind: kind as "expense" | "income" } },
      {
        onSuccess: (c) => {
          setCategoryId((c as Category).id);
          setNewCategory("");
        },
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || value === null) return;
    const common = { amount: value, account_id: accountId, merchant: merchant.trim(), date };
    const body = entry
      ? { ...common, category_id: transfer ? null : categoryId, ...(transfer ? { to_account_id: toAccountId } : {}) }
      : { ...common, kind, category_id: transfer ? null : categoryId, to_account_id: transfer ? toAccountId : null };
    const what = `${KINDS.find((k) => k.kind === kind)?.label} of ${rupees(value)}`;
    save.mutate(
      { id: entry?.id, body, label: merchant.trim() ? `${what} (${merchant.trim()})` : what },
      {
        onSuccess: (result) => {
          toast(entry ? "Saved" : isQueued(result) ? `${what} saved offline · sent when you’re back online` : `${what} saved`);
          if (!entry) {
            setAmount("");
            setMerchant("");
          }
          onDone?.();
        },
      },
    );
  };

  if (!open.length) {
    return <p className="text-sm text-ink-2">Add an account first (above), then entries go here.</p>;
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {!entry && (
        <div className="grid grid-cols-3 rounded-full bg-surface-2 p-1" role="group" aria-label="Kind of entry">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              aria-pressed={kind === k.kind}
              onClick={() => pickKind(k.kind)}
              className={`min-h-11 rounded-full text-[13.5px] font-medium transition-colors ${kind === k.kind ? k.on : "text-ink-2 hover:text-ink"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}

      <Field label="Amount (₹)">
        <input
          className="field text-lg tabular-nums"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          required
          autoFocus={!entry} data-autofocus={!entry || undefined}
          aria-invalid={amount !== "" && value === null}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={kind === "income" ? "Received in" : transfer ? "From" : "Paid from"}>
          <AccountSelect accounts={open} value={accountId} onChange={setAccountId} />
        </Field>
        {transfer ? (
          <Field label="To">
            <AccountSelect accounts={open.filter((a) => a.id !== accountId)} value={toAccountId} onChange={setToAccountId} />
          </Field>
        ) : (
          <Field label="Date">
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        )}
      </div>
      {transfer && (
        <Field label="Date">
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      )}

      {!transfer && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-2">{kind === "income" ? "Income" : "Expense"} category</legend>
          <div className="flex flex-wrap gap-1.5">
            {shown.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoryId === c.id}
                onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
                className={`chip min-h-9 px-3 ${categoryId === c.id ? "bg-inverse text-on-inverse" : "bg-surface-2 text-ink-2 hover:text-ink"}`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className="field min-w-0 flex-1"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), createCategory())}
              placeholder={`New ${kind} category, e.g. ${kind === "income" ? "Bonus" : "Pets"}`}
              maxLength={40}
              aria-label={`New ${kind} category`}
            />
            <button type="button" className="btn btn-ghost shrink-0" onClick={createCategory} disabled={!newCategory.trim() || addCategory.isPending}>
              <Plus size={16} aria-hidden /> Category
            </button>
          </div>
        </fieldset>
      )}

      <Field label="Note">
        <input
          className="field"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          placeholder={transfer ? "ATM withdrawal" : kind === "income" ? "December salary" : "Lunch with Rahul"}
          maxLength={120}
        />
      </Field>

      {entry && <ReceiptField entry={entry} />}

      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {save.error.message}
        </p>
      )}
      <div className="flex items-center gap-2">
        {entry && (
          <button
            type="button"
            className="btn px-3 text-danger hover:bg-tint-peach"
            disabled={remove.isPending}
            onClick={() => remove.mutate(entry.id, { onSuccess: () => (toast("Entry deleted"), onDone?.()), onError: (e) => toast(e.message, "error") })}
          >
            <Trash2 size={16} aria-hidden /> Delete
          </button>
        )}
        <button type="submit" className={`btn flex-1 ${SAVE_STYLE[kind]}`} disabled={save.isPending || !ready}>
          {entry ? "Save" : `Save ${kind}`}
        </button>
      </div>
    </form>
  );
}

export function AccountSelect({ accounts, value, onChange, id }: { accounts: Account[]; value: string; onChange: (id: string) => void; id?: string }) {
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)} required>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
