"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { Account, Category, Entry, MonthSummary } from "@/lib/api";
import { useDeleteAccount, useSaveAccount, useSetBudget } from "@/lib/api/money";
import { formatDay, formatMonth, formatTime, type IsoDate, monthEnd } from "@/lib/format";
import { addedIn, balanceLabel, barShare, entryAmount, entryMeta, parseAmount, rupees, startedWith } from "@/lib/money";

import { EntryForm } from "./entry-form";

const ACCOUNT_TINT = ["bg-tint-lavender text-violet-ink", "bg-tint-sky text-blue-ink", "bg-tint-sage text-green-ink", "bg-tint-sand text-paper-accent", "bg-tint-peach text-danger"];
const KIND_LABEL: Record<Account["kind"], string> = { bank: "Bank", cash: "Cash", card: "Card", wallet: "Wallet" };

// ---------- accounts ----------

/** Each account over the month on screen: what it brought in from last month, what moved, and
 *  what it closed with. */
export function AccountsRow({ accounts, summary, today }: { accounts: Account[]; summary: MonthSummary | undefined; today: IsoDate }) {
  const [editing, setEditing] = useState<Account | null>(null);
  const shown = accounts.filter((a) => !a.archived);
  const months = new Map(summary?.accounts?.map((m) => [m.account_id, m]));
  return (
    <section aria-labelledby="accounts-heading">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="accounts-heading" className="heading text-[25px]">
          Accounts
        </h2>
        {summary && months.size > 1 && (
          <span className="text-xs text-muted">
            Started {formatMonth(summary.month)} with {rupees(summary.brought_forward)} in all
          </span>
        )}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
        {shown.map((a, i) => (
          <button key={a.id} type="button" onClick={() => setEditing(a)} className="card card-lift rise flex flex-col items-start gap-1 p-4 text-left">
            <span className="flex items-center gap-2 text-[13.5px] font-semibold">
              <span className={`grid size-7 place-items-center rounded-[8px] text-xs font-bold ${ACCOUNT_TINT[i % ACCOUNT_TINT.length]}`} aria-hidden>
                {a.name.slice(0, 1).toUpperCase()}
              </span>
              {a.name}
            </span>
            <AccountBalance account={a} moved={months.get(a.id)} month={summary?.month} today={today} />
          </button>
        ))}
        <AddAccount />
      </div>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Edit account">
        {editing && <AccountForm key={editing.id} account={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </section>
  );
}

function AccountBalance({ account, moved, month, today }: { account: Account; moved: MonthSummary["accounts"][number] | undefined; month: IsoDate | undefined; today: IsoDate }) {
  // The month's figures are still loading (or the account was added a moment ago).
  if (!moved || !month) return <Balance value={account.balance} />;
  const started = startedWith(moved, month);
  if (started === null)
    return (
      <>
        <span className="heading text-[30px] leading-tight text-muted" aria-hidden>
          –
        </span>
        <span className="text-xs text-muted">{addedIn(moved)}</span>
      </>
    );
  return (
    <>
      <Balance value={moved.closing} />
      <span className="text-xs font-medium text-ink-2">{balanceLabel(month, today)}</span>
      <span className="mt-1.5 flex w-full flex-col gap-0.5 border-t border-border pt-2 text-xs text-muted">
        <span>{started}</span>
        <span className="flex flex-wrap gap-x-2">
          <span>
            In <span className="font-medium text-green-ink">+{rupees(moved.money_in)}</span>
          </span>
          <span>
            Out <span className="font-medium text-danger">−{rupees(moved.money_out)}</span>
          </span>
        </span>
      </span>
    </>
  );
}

function Balance({ value }: { value: number }) {
  return <span className={`heading text-[30px] leading-tight ${value < 0 ? "text-danger" : ""}`}>{rupees(value)}</span>;
}

function AddAccount() {
  const [name, setName] = useState("");
  const [opening, setOpening] = useState("");
  const save = useSaveAccount();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = opening.trim() ? parseAmount(opening) : 0;
    if (!name.trim() || amount === null) return;
    const kind = /cash/i.test(name) ? "cash" : /card/i.test(name) ? "card" : /wallet|paytm|phonepe/i.test(name) ? "wallet" : "bank";
    save.mutate(
      { body: { name: name.trim(), opening_balance: amount, kind } },
      { onSuccess: () => (setName(""), setOpening(""), toast("Account added")), onError: (er) => toast(er.message, "error") },
    );
  };
  return (
    <form onSubmit={submit} className="card flex flex-col gap-2 p-4">
      <span className="text-[13px] font-semibold">Add an account</span>
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. HDFC" maxLength={60} aria-label="Account name" />
      <div className="flex flex-wrap gap-2">
        <input className="field min-w-[104px] flex-1" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="₹ opening" aria-label="Opening amount" />
        <button type="submit" className="btn flex-1 bg-inverse px-4 text-on-inverse" disabled={!name.trim() || save.isPending}>
          Add
        </button>
      </div>
    </form>
  );
}

function AccountForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const [name, setName] = useState(account.name);
  const [kind, setKind] = useState(account.kind);
  const [opening, setOpening] = useState(String(account.opening_balance));
  const save = useSaveAccount();
  const remove = useDeleteAccount();
  const amount = Number(opening);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ id: account.id, body: { name: name.trim(), kind, opening_balance: amount } }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <Select value={kind} onChange={(v) => setKind(v as Account["kind"])}>
            {Object.entries(KIND_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Opening amount (₹)">
          <input className="field" type="number" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} required />
        </Field>
      </div>
      {save.error && <p role="alert" className="text-sm text-danger">{save.error.message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {account.entries === 0 ? (
          <button type="button" className="btn px-3 text-danger hover:bg-tint-peach" onClick={() => remove.mutate(account.id, { onSuccess: onDone })}>
            Delete
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => save.mutate({ id: account.id, body: { archived: true } }, { onSuccess: () => (toast(`${account.name} archived`), onDone()) })}
          >
            Archive
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !name.trim() || Number.isNaN(amount)}>
          Save
        </button>
      </div>
    </form>
  );
}

// ---------- the navy band ----------

export function SummaryBand({ summary, today }: { summary: MonthSummary | undefined; today: IsoDate | null }) {
  const [budgetOpen, setBudgetOpen] = useState(false);
  if (!summary) return <div className="h-[120px] animate-pulse rounded-[22px] bg-navy" aria-hidden />;
  const isPast = summary.days_left === 0;
  return (
    <section aria-label="This month" className="rise grid grid-cols-2 gap-4 rounded-[22px] bg-navy p-5 text-on-navy ring-1 ring-navy-border ring-inset md:grid-cols-4 md:p-6">
      <Stat label="Income this month" value={rupees(summary.income)} tone="text-on-navy-green" />
      <Stat
        label="Expenses this month"
        value={rupees(summary.expenses)}
        tone="text-on-navy-coral"
        note={summary.budget ? `of ${rupees(summary.budget)} budget` : undefined}
        action={
          <button type="button" className="text-left text-xs font-medium text-nav-ink underline underline-offset-2 hover:text-on-navy" onClick={() => setBudgetOpen(true)}>
            {summary.budget ? "Change budget" : "Set a monthly budget"}
          </button>
        }
      />
      <Stat
        label="Saved so far"
        value={rupees(summary.saved)}
        tone={summary.saved < 0 ? "text-on-navy-coral" : "text-on-navy"}
        note={summary.saved_percent !== null ? `${summary.saved_percent}% of income` : undefined}
      />
      {summary.budget && !isPast ? (
        <Stat
          label="Safe to spend"
          value={rupees(summary.safe_per_day ?? 0)}
          tone="text-on-navy-amber"
          note={`a day until ${formatDay(monthEnd(summary.month)).slice(4)}`}
        />
      ) : (
        <Stat label="Spent today" value={rupees(summary.today_spent)} tone="text-on-navy-amber" note={today ? formatDay(today) : undefined} />
      )}
      <Dialog open={budgetOpen} onClose={() => setBudgetOpen(false)} title="Monthly budget">
        {budgetOpen && <BudgetForm month={summary.month} current={summary.budget} onDone={() => setBudgetOpen(false)} />}
      </Dialog>
    </section>
  );
}

function Stat({ label, value, tone, note, action }: { label: string; value: string; tone: string; note?: string; action?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-nav-ink">{label}</span>
      <span className={`heading truncate text-[30px] leading-tight md:text-[36px] ${tone}`}>{value}</span>
      {note && <span className="text-xs text-nav-ink">{note}</span>}
      {action}
    </div>
  );
}

function BudgetForm({ month, current, onDone }: { month: IsoDate; current: number | null; onDone: () => void }) {
  const [amount, setAmount] = useState(current ? String(current) : "");
  const set = useSetBudget();
  const value = parseAmount(amount);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        set.mutate({ month, amount: value }, { onSuccess: () => (toast("Budget saved"), onDone()) });
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm text-ink-2">One amount for everything you spend in a month. It carries into later months until you change it.</p>
      <Field label="Budget a month (₹)">
        <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="25,000" autoFocus data-autofocus />
      </Field>
      <div className="flex gap-2">
        {current && (
          <button type="button" className="btn btn-ghost" onClick={() => set.mutate({ month, amount: null }, { onSuccess: onDone })}>
            Remove budget
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={value === null || set.isPending}>
          Save
        </button>
      </div>
    </form>
  );
}

// ---------- entries ----------

const TONE = {
  expense: { badge: "bg-tint-peach text-danger", text: "text-danger", mark: "−" },
  income: { badge: "bg-tint-sage text-green-ink", text: "text-green-ink", mark: "+" },
  transfer: { badge: "bg-tint-sky text-blue-ink", text: "text-blue-ink", mark: "→" },
} as const;

export function EntryRow({ entry, onOpen }: { entry: Entry; onOpen: (e: Entry) => void }) {
  const amount = entryAmount(entry);
  const tone = TONE[amount.tone];
  return (
    <li className="border-t border-border first:border-t-0">
      <button type="button" onClick={() => onOpen(entry)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
        <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] text-sm font-bold ${tone.badge}`} aria-hidden>
          {tone.mark}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium">{entry.merchant || entry.category || (entry.kind === "transfer" ? "Transfer" : "Entry")}</span>
          <span className="block truncate text-xs text-muted">
            {entryMeta(entry)} · {formatDay(entry.date)}
            {entry.time ? `, ${formatTime(entry.time)}` : ""}
          </span>
        </span>
        <span className={`shrink-0 font-mono text-[13.5px] font-semibold tabular-nums ${tone.text}`}>{amount.text}</span>
      </button>
    </li>
  );
}

export function EntryDialog({ entry, accounts, categories, today, onClose }: { entry: Entry | null; accounts: Account[]; categories: Category[]; today: IsoDate; onClose: () => void }) {
  return (
    <Dialog open={entry !== null} onClose={onClose} title={entry ? `Edit ${entry.kind}` : "Entry"}>
      {entry && <EntryForm key={entry.id} entry={entry} accounts={accounts} categories={categories} today={today} onDone={onClose} />}
    </Dialog>
  );
}

export function RecentEntries({ entries, onOpen }: { entries: Entry[] | undefined; onOpen: (e: Entry) => void }) {
  return (
    <section className="card" aria-labelledby="recent-heading">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="recent-heading" className="heading text-[25px]">
          Recent entries
        </h2>
        <span className="flex items-center gap-3 text-xs text-muted">
          <Legend dot="bg-green" label="Income" />
          <Legend dot="bg-coral" label="Expense" />
          <Legend dot="bg-primary" label="Transfer" />
        </span>
      </div>
      {!entries ? (
        <div className="h-40 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : entries.length === 0 ? (
        <p className="py-3 text-sm text-ink-2">No entries this month yet.</p>
      ) : (
        <ul>
          {entries.map((e) => (
            <EntryRow key={e.id} entry={e} onOpen={onOpen} />
          ))}
        </ul>
      )}
      <Link href="/money?view=entries" className="mt-2 inline-block text-[13px] font-medium text-primary hover:text-primary-hover">
        All entries and filters
      </Link>
    </section>
  );
}

function Legend({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`size-2 rounded-full ${dot}`} aria-hidden /> {label}
    </span>
  );
}

// ---------- spending by category ----------

const BAR = ["bg-coral", "bg-amber", "bg-sky", "bg-violet", "bg-green", "bg-muted"];

export function CategoryBars({ rows, title = "Spending by category" }: { rows: MonthSummary["by_category"] | undefined; title?: string }) {
  const max = Math.max(1, ...(rows ?? []).map((r) => r.spent));
  return (
    <section className="card" aria-labelledby="bars-heading">
      <h2 id="bars-heading" className="heading mb-3 text-[25px]">
        {title}
      </h2>
      {!rows ? (
        <div className="h-32 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : rows.length === 0 ? (
        <p className="text-sm text-ink-2">Nothing spent yet this month.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.map((r, i) => {
            const share = barShare(r.spent, r.limit, max);
            return (
              <li key={r.category_id ?? "none"} className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 text-[13px] md:grid-cols-[110px_minmax(0,1fr)_auto]">
                <span className="truncate">{r.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
                  <span className={`grow block h-full rounded-full ${share.over ? "bg-danger" : BAR[i % BAR.length]}`} style={{ width: `${share.percent}%` }} />
                </span>
                <span className="text-right font-mono text-[12.5px] tabular-nums">
                  <span className={share.over ? "font-semibold text-danger" : "font-semibold"}>{rupees(r.spent)}</span>
                  {r.limit !== null && <span className="text-muted"> / {rupees(r.limit)}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
