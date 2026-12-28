"use client";

import { ReceiptText, Target, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { confirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import type { IpoApplication } from "@/lib/api";
import { useDeleteApplication, useUpdateApplication } from "@/lib/api/ipos";
import { blockedMoney, minLots, sellPlan, type Summary, shortDay, track } from "@/lib/ipo";
import { rupees } from "@/lib/money";

type Props = { applications: IpoApplication[]; ipos: Summary[]; today: string };

const STATUS: Record<IpoApplication["status"], { label: string; tone: string }> = {
  applied: { label: "Waiting for allotment", tone: "bg-tint-sky text-blue-ink" },
  allotted: { label: "Got shares", tone: "bg-tint-sage text-green-ink" },
  not_allotted: { label: "Not allotted", tone: "bg-surface-2 text-ink-2" },
  sold: { label: "Sold", tone: "bg-tint-lavender text-violet-ink" },
};

const toneOf = (v: number) => (v === 0 ? "text-muted" : v > 0 ? "text-green-ink" : "text-danger");
const signed = (v: number) => (v > 0 ? `+${rupees(v)}` : rupees(v));

/** Your bids: allotment, the listing-day selling plan, and what each one made. */
export function ApplicationsView({ applications, ipos, today }: Props) {
  if (!applications.length) {
    return (
      <EmptyState icon={ReceiptText} title="No applications yet">
        Tap “I applied” on an open IPO. You’ll get reminders, then a selling plan on listing day.
      </EmptyState>
    );
  }
  const t = track(applications);
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Track record" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Applied" value={String(t.applied)} />
        <Stat label="Got shares" value={t.decided ? `${t.got} of ${t.decided}` : "—"} />
        <Stat label="Profit from sales" value={signed(t.profit)} tone={toneOf(t.profit)} />
        <Stat label="Blocked by bids" value={rupees(blockedMoney(applications))} />
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {applications.map((a) => (
          <ApplicationCard key={a.id} application={a} ipo={ipos.find((i) => i.name === a.ipo_name)} today={today} />
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "text-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card flex flex-col gap-1 !p-4">
      <span className="text-xs text-muted">{label}</span>
      <span className={`text-xl font-bold tracking-tight ${tone}`}>{value}</span>
    </div>
  );
}

function ApplicationCard({ application: a, ipo, today }: { application: IpoApplication; ipo: Summary | undefined; today: string }) {
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const status = STATUS[a.status];
  const save = (body: Parameters<typeof update.mutate>[0], done?: string) =>
    update.mutate(body, { onSuccess: () => done && toast(done), onError: (e) => toast(e.message, "error") });

  return (
    <article className="card flex min-w-0 flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-semibold">{a.ipo_name}</h3>
          <p className="text-[13px] text-muted">
            {a.segment} · {a.lots} {a.lots === 1 ? "lot" : "lots"} at {rupees(a.price)} · {rupees(a.amount)}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${status.tone}`}>{status.label}</span>
      </div>

      {a.status === "applied" && <AllotmentForm application={a} ipo={ipo} today={today} onSave={save} busy={update.isPending} />}
      {a.status === "allotted" && <SellingPlan application={a} ipo={ipo} today={today} onSave={save} busy={update.isPending} />}
      {a.status === "sold" && a.profit != null && (
        <p className="rounded-[var(--radius-tile)] bg-surface-2 p-3.5 text-sm">
          Sold {a.shares?.toLocaleString("en-IN")} shares at {rupees(a.sold_price as number)}
          {a.sold_on ? ` on ${shortDay(a.sold_on)}` : ""}:{" "}
          <b className={`font-semibold ${toneOf(a.profit)}`}>
            {a.profit >= 0 ? "profit" : "loss"} {rupees(Math.abs(a.profit))}
          </b>{" "}
          before tax and charges.
        </p>
      )}
      {a.status === "not_allotted" && <p className="text-sm text-ink-2">No shares this time; the blocked money is released.</p>}

      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3">
        {a.status !== "applied" ? (
          <button type="button" className="btn btn-ghost" disabled={update.isPending} onClick={() => save({ id: a.id, status: a.status === "sold" ? "allotted" : "applied" })}>
            Undo
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="btn btn-ghost text-danger"
          disabled={remove.isPending}
          onClick={async () => {
            if (await confirm({ title: `Remove ${a.ipo_name}?`, body: "It leaves your applications.", action: "Remove" })) remove.mutate(a.id, { onError: (e) => toast(e.message, "error") });
          }}
        >
          <Trash2 size={15} aria-hidden /> Remove
        </button>
      </div>
    </article>
  );
}

type FormProps = {
  application: IpoApplication;
  ipo: Summary | undefined;
  today: string;
  busy: boolean;
  onSave: (body: { id: string } & Record<string, unknown>, done?: string) => void;
};

function AllotmentForm({ application: a, ipo, today, busy, onSave }: FormProps) {
  const lot = ipo?.lot ?? null;
  const [shares, setShares] = useState(lot ? String(lot * minLots({ segment: a.segment })) : "");
  const known = ipo?.allot && ipo.allot <= today;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ id: a.id, status: "allotted", shares: Number(shares) }, "Nice! Your selling plan is ready");
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">
        {ipo?.allot ? `Allotment ${known ? "is out" : `on ${shortDay(ipo.allot)}`}.` : "Allotment date not announced yet."}{" "}
        {ipo?.check && known ? (
          <a href={ipo.check} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">
            Check it on the registrar’s site
          </a>
        ) : null}
      </p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Shares you got</span>
          <input className="field" type="number" inputMode="numeric" min={1} value={shares} onChange={(e) => setShares(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !Number(shares)}>
          Got shares
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => onSave({ id: a.id, status: "not_allotted" })}>
          Not allotted
        </button>
      </form>
    </div>
  );
}

/** The listing-day plan: what the grey market expects, then concrete prices once it opens. */
function SellingPlan({ application: a, ipo, today, busy, onSave }: FormProps) {
  const shares = a.shares ?? 0;
  const planIpo = ipo ?? { segment: a.segment, size: null, lot: null, listingPrice: null, gmpLow: null, gmpHigh: null };
  const plan = sellPlan(planIpo, a.price, shares, a.open_price);
  const [open, setOpen] = useState(a.open_price ? String(a.open_price) : "");
  const [sold, setSold] = useState("");
  const listsToday = ipo?.listing === today;
  const limit = plan.band == null ? null : `${Math.round(plan.band * 100)}%`;

  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Selling plan" className="flex flex-col gap-3 rounded-[var(--radius-tile)] bg-tint-sky p-3.5">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-blue-ink">
          <Target size={15} aria-hidden /> Selling plan · {shares.toLocaleString("en-IN")} shares at {rupees(a.price)}
        </h4>
        <p className="text-[13px] leading-relaxed text-ink-2">
          {plan.expected != null ? (
            <>
              The grey market expects about <b className="text-ink">{rupees(plan.expected)}</b>
              {plan.range && plan.range[0] !== plan.range[1] ? ` (sites: ${rupees(plan.range[0])} to ${rupees(plan.range[1])})` : ""}
              {" "}= {signed(Math.round((plan.expected - a.price) * shares))} on your shares.
            </>
          ) : (
            "No GMP for this IPO, so no expected price."
          )}{" "}
          {limit ? `On listing day it can move at most ${limit} from its opening price.` : ""}
          {plan.openCap ? ` SME listings can’t open above ${rupees(plan.openCap)}.` : ""}
        </p>

        {plan.opened ? (
          <>
            <p className="text-[13px] font-medium text-ink">
              {plan.opened.mood === "strong"
                ? `It opened at ${rupees(a.open_price as number)}, at or above what the grey market expected.`
                : plan.opened.mood === "soft"
                  ? `It opened at ${rupees(a.open_price as number)}, below the grey market’s price.`
                  : `It opened at ${rupees(a.open_price as number)}, below your price.`}
            </p>
            <ol className="flex flex-col gap-2">
              {plan.opened.steps.map((s, i) => (
                <li key={s.text} className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="text-ink-2">
                    {i + 1}. {s.text}
                  </span>
                  <span className="shrink-0 text-right">
                    <b className="font-semibold text-ink">{rupees(s.price)}</b> <span className={toneOf(s.profit)}>{signed(s.profit)}</span>
                  </span>
                </li>
              ))}
            </ol>
            {plan.opened.upper != null && plan.opened.best != null && (
              <p className="rounded-[var(--radius-control)] bg-surface px-3 py-2 text-[13px]">
                <b className="font-semibold">Most it can make today:</b> all shares at the upper limit, {rupees(plan.opened.upper)} ={" "}
                <span className={`font-semibold ${toneOf(plan.opened.best)}`}>{signed(plan.opened.best)}</span>. Nobody can know if it gets there.
              </p>
            )}
          </>
        ) : (
          <p className="text-[13px] text-ink-2">{listsToday ? "It lists today at 10 am. " : ""}Enter the opening price when it lists to get exact prices for each step.</p>
        )}

        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ id: a.id, open_price: Number(open) });
          }}
        >
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Opening price</span>
            <input className="field" type="number" inputMode="decimal" min={0.05} step={0.05} value={open} onChange={(e) => setOpen(e.target.value)} required />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy || !Number(open)}>
            {a.open_price ? "Update plan" : "Make my plan"}
          </button>
        </form>
        <p className="text-xs text-muted">A plan, not advice: prices are before tax and charges, and the market can do anything.</p>
      </section>

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ id: a.id, status: "sold", sold_price: Number(sold) }, "Sale saved");
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Sold at (per share)</span>
          <input className="field" type="number" inputMode="decimal" min={0.05} step={0.05} value={sold} onChange={(e) => setSold(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-ghost" disabled={busy || !Number(sold)}>
          I sold
        </button>
      </form>
    </div>
  );
}
