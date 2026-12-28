"use client";

import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { SplitsOverview } from "@/lib/api";
import { useCreateSplit, useDeleteSplit, useSettleUp } from "@/lib/api/money";
import { formatDay, type IsoDate } from "@/lib/format";
import { parseAmount, rupees } from "@/lib/money";

type ShareDraft = { person: string; amount: string; owed_by: "them" | "me" };

/** Split a bill (SPEC 3.10): shares per friend, who owes whom, settle up. */
export function SplitDialog({ open, onClose, splits, today }: { open: boolean; onClose: () => void; splits: SplitsOverview | undefined; today: IsoDate }) {
  return (
    <Dialog open={open} onClose={onClose} title="Split a bill">
      {open && <SplitBody splits={splits} today={today} />}
    </Dialog>
  );
}

function SplitBody({ splits, today }: { splits: SplitsOverview | undefined; today: IsoDate }) {
  const [title, setTitle] = useState("");
  const [total, setTotal] = useState("");
  const [shares, setShares] = useState<ShareDraft[]>([{ person: "", amount: "", owed_by: "them" }]);
  const create = useCreateSplit();
  const settle = useSettleUp();
  const remove = useDeleteSplit();

  const totalValue = parseAmount(total);
  const set = (i: number, patch: Partial<ShareDraft>) => setShares((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  // Even split: the total over everyone, me included.
  const evenly = () => {
    if (totalValue === null) return;
    const each = Math.round((totalValue / (shares.length + 1)) * 100) / 100;
    setShares((list) => list.map((s) => ({ ...s, amount: String(each) })));
  };
  const valid = title.trim() && shares.every((s) => s.person.trim() && parseAmount(s.amount) !== null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    create.mutate(
      {
        title: title.trim(),
        date: today,
        shares: shares.map((s) => ({ person: s.person.trim(), amount: parseAmount(s.amount)!, owed_by: s.owed_by })),
      },
      {
        onSuccess: () => {
          toast("Split saved");
          setTitle("");
          setTotal("");
          setShares([{ person: "", amount: "", owed_by: "them" }]);
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
          <Field label="What">
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner at Agashiye" maxLength={120} required />
          </Field>
          <Field label="Total (₹)">
            <input className="field" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="2,400" />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium text-ink-2">
            Shares
            <button type="button" className="text-[13px] font-medium text-primary disabled:text-muted" onClick={evenly} disabled={totalValue === null}>
              Split evenly with me
            </button>
          </legend>
          {shares.map((s, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_96px_auto_auto] items-center gap-2">
              <input className="field" value={s.person} onChange={(e) => set(i, { person: e.target.value })} placeholder="Name" maxLength={80} aria-label={`Person ${i + 1}`} />
              <input className="field" inputMode="decimal" value={s.amount} onChange={(e) => set(i, { amount: e.target.value })} placeholder="₹" aria-label={`Share ${i + 1}`} />
              <Select value={s.owed_by} onChange={(v) => set(i, { owed_by: v as ShareDraft["owed_by"] })} aria-label={`Who owes, share ${i + 1}`}>
                <option value="them">owes me</option>
                <option value="me">I owe</option>
              </Select>
              <button
                type="button"
                className="grid size-11 place-items-center rounded-full text-muted hover:text-danger"
                onClick={() => setShares((list) => list.filter((_, j) => j !== i))}
                disabled={shares.length === 1}
                aria-label={`Remove share ${i + 1}`}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-ghost self-start" onClick={() => setShares((l) => [...l, { person: "", amount: "", owed_by: "them" }])} disabled={shares.length >= 20}>
            <Plus size={16} aria-hidden /> Person
          </button>
        </fieldset>
        {create.error && <p role="alert" className="text-sm text-danger">{create.error.message}</p>}
        <button type="submit" className="btn btn-primary self-end" disabled={!valid || create.isPending}>
          Save split
        </button>
      </form>

      {splits && splits.people.length > 0 && (
        <section aria-label="Balances" className="border-t border-border pt-4">
          <h3 className="mb-2 text-sm font-semibold">
            Friends owe you {rupees(splits.owed_to_you)} · you owe {rupees(splits.you_owe)}
          </h3>
          <ul className="flex flex-col">
            {splits.people.map((p) => (
              <li key={p.person_id} className="flex min-h-12 items-center gap-3 border-t border-border first:border-t-0">
                <span className="min-w-0 flex-1 text-[13.5px]">
                  {p.person} <span className="text-muted">{p.net > 0 ? "owes you" : "you owe"}</span>
                </span>
                <span className={`font-mono text-[13.5px] font-semibold ${p.net > 0 ? "text-green-ink" : "text-danger"}`}>{rupees(Math.abs(p.net))}</span>
                <button type="button" className="btn btn-ghost px-3" onClick={() => settle.mutate(p.person_id, { onSuccess: () => toast(`Settled up with ${p.person}`) })}>
                  Settle up
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {splits && splits.splits.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-[13px] text-muted">Past splits ({splits.splits.length})</summary>
          <ul className="mt-2">
            {splits.splits.map((s) => (
              <li key={s.id} className="flex min-h-11 items-center gap-3 border-t border-border first:border-t-0">
                <span className="min-w-0 flex-1 truncate">
                  {s.title} <span className="text-muted">· {formatDay(s.date)} · {s.shares.map((x) => x.person).join(", ")}</span>
                </span>
                <button type="button" className="grid size-11 place-items-center text-muted hover:text-danger" onClick={() => remove.mutate(s.id)} aria-label={`Delete ${s.title}`}>
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
