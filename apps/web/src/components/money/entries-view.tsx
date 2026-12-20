"use client";

import { Download } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Account, Category, Entry } from "@/lib/api";
import { type EntryQuery, exportEntries, useEntries } from "@/lib/api/money";
import type { IsoDate } from "@/lib/format";
import { rupees } from "@/lib/money";
import { useDebounced } from "@/lib/use-debounced";

import { EntryDialog, EntryRow } from "./overview-cards";

const PAGE = 50;

/** Every entry, with search and filters (SPEC 3.10): date, category, account, merchant, amount. */
export function EntriesView({ accounts, categories, today, month }: { accounts: Account[]; categories: Category[]; today: IsoDate; month: { start: IsoDate; end: IsoDate } }) {
  const [filter, setFilter] = useState<EntryQuery>({ start: month.start, end: month.end });
  const [q, setQ] = useState("");
  const [pages, setPages] = useState(1);
  const [open, setOpen] = useState<Entry | null>(null);
  const search = useDebounced(q, 300);
  const query = { ...filter, q: search || undefined };
  const { data, isFetching } = useEntries(query, PAGE * pages, 0);
  const set = (patch: Partial<EntryQuery>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setPages(1);
  };
  const spent = data?.items.filter((e) => e.kind === "expense").reduce((sum, e) => sum + e.amount, 0) ?? 0;
  const earned = data?.items.filter((e) => e.kind === "income").reduce((sum, e) => sum + e.amount, 0) ?? 0;

  return (
    <section className="card" aria-labelledby="entries-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="entries-heading" className="heading text-[25px]">
          All entries
        </h2>
        <button type="button" className="btn btn-ghost" onClick={() => exportEntries(query).catch((e: Error) => toast(e.message, "error"))}>
          <Download size={16} aria-hidden /> Export these as CSV
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8">
        <input className="field col-span-2" type="search" value={q} onChange={(e) => (setQ(e.target.value), setPages(1))} placeholder="Search merchant or note" aria-label="Search" maxLength={100} />
        <select className="field" value={filter.kind ?? ""} onChange={(e) => set({ kind: (e.target.value || undefined) as EntryQuery["kind"] })} aria-label="Kind">
          <option value="">All kinds</option>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
          <option value="transfer">Transfers</option>
        </select>
        <select className="field" value={filter.account_id ?? ""} onChange={(e) => set({ account_id: e.target.value || undefined })} aria-label="Account">
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select className="field" value={filter.category_id ?? ""} onChange={(e) => set({ category_id: e.target.value || undefined })} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parent_id ? `↳ ${c.name}` : c.name}
            </option>
          ))}
        </select>
        <input className="field" type="date" value={filter.start ?? ""} onChange={(e) => set({ start: e.target.value || undefined })} aria-label="From" />
        <input className="field" type="date" value={filter.end ?? ""} onChange={(e) => set({ end: e.target.value || undefined })} aria-label="To" />
        <input
          className="field"
          inputMode="decimal"
          placeholder="Min ₹"
          aria-label="Minimum amount"
          onChange={(e) => set({ min_amount: e.target.value ? Number(e.target.value) || undefined : undefined })}
        />
      </div>
      <p className="mt-3 text-xs text-muted" aria-live="polite">
        {data ? `${data.total} ${data.total === 1 ? "entry" : "entries"} · shown: spent ${rupees(spent)}, received ${rupees(earned)}` : "Loading…"}
      </p>
      {!data ? (
        <div className="mt-2 flex flex-col gap-2" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-[12px] bg-surface-2" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <p className="py-4 text-sm text-ink-2">Nothing matches. Try a wider date range.</p>
      ) : (
        <ul className="mt-1">
          {data.items.map((e) => (
            <EntryRow key={e.id} entry={e} onOpen={setOpen} />
          ))}
        </ul>
      )}
      {data && data.items.length < data.total && (
        <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setPages((p) => p + 1)} disabled={isFetching}>
          Show more
        </button>
      )}
      <EntryDialog entry={open} accounts={accounts} categories={categories} today={today} onClose={() => setOpen(null)} />
    </section>
  );
}
