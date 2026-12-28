"use client";

import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import type { Account, Bill, Category, Goal, Jar, SplitsOverview, Trip } from "@/lib/api";
import { useDeleteBill, useDeleteJar, useMoveJar, usePayBill, useSaveBill, useSaveJar } from "@/lib/api/money";
import { buildRrule, FREQ_LABEL, type Freq, parseRrule, repeatText } from "@/lib/events";
import { formatDay, isRupees, type IsoDate } from "@/lib/format";
import { parseAmount, rupees } from "@/lib/money";

import { SubscriptionTips } from "./subscription-tips";

const STATUS: Record<Bill["status"], { label: string; chip: string }> = {
  overdue: { label: "Overdue", chip: "bg-tint-peach text-danger" },
  due_today: { label: "Due today", chip: "bg-tint-sand text-paper-accent" },
  upcoming: { label: "Upcoming", chip: "bg-tint-sky text-blue-ink" },
  paid: { label: "Paid", chip: "bg-tint-sage text-green-ink" },
};

type Props = {
  bills: Bill[] | undefined;
  jars: Jar[] | undefined;
  splits: SplitsOverview | undefined;
  accounts: Account[];
  categories: Category[];
  trips: Trip[];
  goals: Goal[];
  today: IsoDate;
  onSplit: () => void;
};

/** Bills and savings (SPEC 3.10): bills with Pay, jars, and what friends owe. */
export function BillsCard({ bills, jars, splits, accounts, categories, trips, goals, today, onSplit }: Props) {
  const [bill, setBill] = useState<{ bill: Bill | null } | null>(null);
  const [jar, setJar] = useState<{ jar: Jar | null } | null>(null);
  const pay = usePayBill();
  const accountName = (id: string | null) => accounts.find((a) => a.id === id)?.name;
  const open = (bills ?? []).filter((b) => !b.archived);

  return (
    <section className="card" aria-labelledby="bills-heading">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bills-heading" className="heading text-[25px]">
          Bills and savings
        </h2>
        <span className="text-xs text-muted">Paid bills leave the calendar</span>
      </div>
      <SubscriptionTips />
      <ul>
        {open.map((b) => (
          <li key={b.id} className="flex min-h-14 items-center gap-3 border-t border-border py-2 first:border-t-0">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setBill({ bill: b })}>
              <span className="block truncate text-[13.5px] font-medium">
                {b.title}
                {accountName(b.account_id) && <span className="text-muted"> · from {accountName(b.account_id)}</span>}
              </span>
              <span className="block truncate text-xs text-muted">
                {repeatText(parseRrule(b.rrule))}
                {b.next_due && ` · due ${formatDay(b.next_due)}`}
                {b.autopay && " · autopay"}
              </span>
            </button>
            <span className="font-mono text-[13.5px] font-semibold tabular-nums">{rupees(b.amount)}</span>
            {b.next_due && (b.status === "due_today" || b.status === "overdue") ? (
              <button
                type="button"
                className="btn bg-inverse px-3 text-[12.5px] text-on-inverse"
                disabled={pay.isPending}
                onClick={() =>
                  pay.mutate(
                    { id: b.id, due_date: b.next_due! },
                    { onSuccess: () => toast(`${b.title} paid: ${rupees(b.amount)} recorded`), onError: (e) => toast(e.message, "error") },
                  )
                }
              >
                Pay
              </button>
            ) : (
              <span className={`chip ${STATUS[b.status].chip}`}>{STATUS[b.status].label}</span>
            )}
          </li>
        ))}

        {(jars ?? []).filter((j) => !j.archived).map((j) => (
          <JarRow key={j.id} jar={j} trip={trips.find((t) => t.id === j.trip_id)} onEdit={() => setJar({ jar: j })} />
        ))}

        {splits && (splits.owed_to_you > 0 || splits.you_owe > 0) && (
          <li className="flex min-h-14 items-center gap-3 border-t border-border py-2">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={onSplit}>
              <span className="block text-[13.5px] font-medium">{splits.owed_to_you > 0 ? "Friends owe you" : "You owe"}</span>
              <span className="block truncate text-xs text-muted">{splits.people.map((p) => `${p.person} ${rupees(Math.abs(p.net))}`).join(" · ")}</span>
            </button>
            <span className={`font-mono text-[13.5px] font-semibold tabular-nums ${splits.owed_to_you > 0 ? "text-green-ink" : "text-danger"}`}>
              {rupees(splits.owed_to_you > 0 ? splits.owed_to_you : splits.you_owe)}
            </span>
          </li>
        )}
      </ul>
      {!open.length && !(jars ?? []).length && <p className="py-2 text-sm text-ink-2">Add a bill to get reminders and see it on the calendar.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setBill({ bill: null })}>
          <Plus size={16} aria-hidden /> Bill
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setJar({ jar: null })}>
          <Plus size={16} aria-hidden /> Savings jar
        </button>
      </div>

      <Dialog open={bill !== null} onClose={() => setBill(null)} title={bill?.bill ? "Edit bill" : "New bill"}>
        {bill && <BillForm key={bill.bill?.id ?? "new"} bill={bill.bill} accounts={accounts} categories={categories} today={today} onDone={() => setBill(null)} />}
      </Dialog>
      <Dialog open={jar !== null} onClose={() => setJar(null)} title={jar?.jar ? "Edit jar" : "New savings jar"}>
        {jar && <JarForm key={jar.jar?.id ?? "new"} jar={jar.jar} trips={trips} goals={goals} onDone={() => setJar(null)} />}
      </Dialog>
    </section>
  );
}

function JarRow({ jar, trip, onEdit }: { jar: Jar; trip: Trip | undefined; onEdit: () => void }) {
  const [amount, setAmount] = useState("");
  const move = useMoveJar();
  const value = parseAmount(amount);
  const put = (sign: 1 | -1) =>
    value !== null &&
    move.mutate({ id: jar.id, amount: sign * value }, { onSuccess: () => (setAmount(""), toast(sign > 0 ? "Saved into the jar" : "Taken out")), onError: (e) => toast(e.message, "error") });
  return (
    <li className="border-t border-border py-2.5 first:border-t-0">
      <div className="flex items-center gap-3">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={onEdit}>
          <span className="block truncate text-[13.5px] font-medium">
            Jar · {jar.name}
            {trip && <span className="text-muted"> · {trip.title}</span>}
          </span>
          <span className="block text-xs text-muted">
            {rupees(jar.saved)} of {rupees(jar.target)}
          </span>
        </button>
        <div className="w-24 shrink-0">
          <ProgressBar percent={(jar.saved / jar.target) * 100} label={`${jar.name} jar`} fill="bg-green" />
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <input className="field min-w-0 flex-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹ amount" aria-label={`Amount for ${jar.name}`} />
        <button type="button" className="btn btn-ghost px-3" disabled={value === null || move.isPending} onClick={() => put(1)}>
          Add
        </button>
        <button type="button" className="btn btn-ghost px-3" disabled={value === null || move.isPending} onClick={() => put(-1)}>
          Take out
        </button>
      </div>
    </li>
  );
}

const BILL_FREQS: Freq[] = ["MONTHLY", "WEEKLY", "YEARLY", "none"];

function BillForm({ bill, accounts, categories, today, onDone }: { bill: Bill | null; accounts: Account[]; categories: Category[]; today: IsoDate; onDone: () => void }) {
  const initial = parseRrule(bill?.rrule ?? "FREQ=MONTHLY");
  const [title, setTitle] = useState(bill?.title ?? "");
  const [amount, setAmount] = useState(bill ? String(bill.amount) : "");
  const [accountId, setAccountId] = useState(bill?.account_id ?? accounts.find((a) => !a.archived)?.id ?? "");
  const [categoryId, setCategoryId] = useState(bill?.category_id ?? "");
  const [start, setStart] = useState(bill?.start_date ?? today);
  const [freq, setFreq] = useState<Freq>(initial.freq);
  const [autopay, setAutopay] = useState(bill?.autopay ?? false);
  const save = useSaveBill();
  const remove = useDeleteBill();
  const value = parseAmount(amount);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value === null) return;
    save.mutate(
      {
        id: bill?.id,
        body: {
          title: title.trim(),
          amount: value,
          account_id: accountId || null,
          category_id: categoryId || null,
          start_date: start,
          rrule: buildRrule({ freq, interval: 1, ends: { kind: "never" } }),
          autopay,
          remind_offsets: bill?.remind_offsets ?? [1440, 0],
        },
      },
      { onSuccess: () => (toast(bill ? "Bill saved" : "Bill added"), onDone()) },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="What">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Electricity" maxLength={120} required autoFocus={!bill} data-autofocus={!bill || undefined} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹)">
          <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label={freq === "none" ? "Due on" : "First due date"}>
          <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Repeats">
          <select className="field" value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
            {BILL_FREQS.map((f) => (
              <option key={f} value={f}>
                {f === "none" ? "Just once" : FREQ_LABEL[f]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Paid from">
          <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose when paying</option>
            {accounts.filter((a) => !a.archived).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Category">
        <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Bills</option>
          {categories.filter((c) => c.kind === "expense" && !c.archived).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} disabled={!accountId} />
        Autopay: record it as paid on the due date
      </label>
      <p className="text-xs text-muted">Reminders come the day before and on the day, at 9 am.</p>
      {save.error && <p role="alert" className="text-sm text-danger">{save.error.message}</p>}
      <div className="flex items-center gap-2">
        {bill && (
          <button type="button" className="btn px-3 text-danger hover:bg-tint-peach" onClick={() => remove.mutate(bill.id, { onSuccess: onDone })}>
            Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !title.trim() || value === null}>
          {bill ? "Save" : "Add bill"}
        </button>
      </div>
    </form>
  );
}

function JarForm({ jar, trips, goals, onDone }: { jar: Jar | null; trips: Trip[]; goals: Goal[]; onDone: () => void }) {
  const [name, setName] = useState(jar?.name ?? "");
  const [target, setTarget] = useState(jar ? String(jar.target) : "");
  const [tripId, setTripId] = useState(jar?.trip_id ?? "");
  const [goalId, setGoalId] = useState(jar?.goal_id ?? "");
  const moneyGoals = goals.filter((g) => g.progress_mode === "target" && isRupees(g.unit));
  const save = useSaveJar();
  const remove = useDeleteJar();
  const value = parseAmount(target);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value === null) return;
        save.mutate({ id: jar?.id, body: { name: name.trim(), target: value, trip_id: tripId || null, goal_id: goalId || null } }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-4"
    >
      <Field label="Saving for">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Rishikesh trip" maxLength={80} required autoFocus={!jar} data-autofocus={!jar || undefined} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Goal (₹)">
          <input className="field" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="15,000" required />
        </Field>
        <Field label="For a trip (optional)">
          <select className="field" value={tripId} onChange={(e) => setTripId(e.target.value)}>
            <option value="">None</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {moneyGoals.length > 0 && (
        <Field label="Counts towards goal (optional)">
          <select className="field" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">None</option>
            {moneyGoals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p className="text-xs text-muted">A jar sets money aside on paper; account balances don&apos;t change. Money put in counts towards the goal you pick.</p>
      {save.error && <p role="alert" className="text-sm text-danger">{save.error.message}</p>}
      <div className="flex items-center gap-2">
        {jar && (
          <button type="button" className="btn px-3 text-danger hover:bg-tint-peach" onClick={() => remove.mutate(jar.id, { onSuccess: onDone })}>
            Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary ml-auto" disabled={save.isPending || !name.trim() || value === null}>
          {jar ? "Save" : "Add jar"}
        </button>
      </div>
    </form>
  );
}

