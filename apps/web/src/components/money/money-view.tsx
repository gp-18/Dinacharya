"use client";

import { ChevronLeft, ChevronRight, Download, Split, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Entry } from "@/lib/api";
import { useGoals } from "@/lib/api/goals";
import {
  exportEntries,
  useAccounts,
  useBills,
  useCategories,
  useEntries,
  useJars,
  useMoneyReport,
  useMoneySummary,
  useSplits,
} from "@/lib/api/money";
import { useTrips } from "@/lib/api/plans";
import { addMonths, formatMonth, type IsoDate, monthEnd, monthStart } from "@/lib/format";
import { rupees } from "@/lib/money";
import { useQueryParams } from "@/lib/use-query-params";
import { useToday } from "@/lib/use-today";

import { BillsCard } from "./bills-card";
import { CategoriesCard } from "./categories-card";
import { EntriesView } from "./entries-view";
import { EntryForm } from "./entry-form";
import { ImportDialog } from "./import-dialog";
import { AccountsRow, CategoryBars, EntryDialog, RecentEntries, SummaryBand } from "./overview-cards";
import { ReportsView } from "./reports-view";
import { SplitDialog } from "./split-dialog";

const VIEWS = ["overview", "entries", "reports"] as const;
type View = (typeof VIEWS)[number];
const MONTH_PARAM = /^\d{4}-\d{2}$/;

/** Money (SPEC 3.10): accounts, the month at a glance, entries, categories, bills and savings. */
export function MoneyView() {
  const [params, navigate] = useQueryParams();
  const today = useToday();
  const view: View = (VIEWS as readonly string[]).includes(params.get("view") ?? "") ? (params.get("view") as View) : "overview";
  const monthParam = params.get("month");
  const month = monthParam && MONTH_PARAM.test(monthParam) ? `${monthParam}-01` : today ? monthStart(today) : null;
  const range = month ? { start: month, end: monthEnd(month) } : null;

  const { data: summary } = useMoneySummary(month);
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: recent } = useEntries(range ? { start: range.start, end: range.end } : {}, 7);
  const { data: bills } = useBills();
  const { data: jars } = useJars();
  const { data: splits } = useSplits();
  const { data: trips } = useTrips();
  const { data: goals } = useGoals(month, range?.end ?? null);
  const { data: report } = useMoneyReport(view === "reports" ? month : null);

  const [importing, setImporting] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [open, setOpen] = useState<Entry | null>(null);

  const goMonth = (by: number) => {
    if (!month || !today) return;
    const next = addMonths(month, by);
    navigate({ month: next === monthStart(today) ? null : next.slice(0, 7) });
  };

  const ready = today && month && range && accounts && categories;

  // The "Add expense" home-screen shortcut opens /money#add: once the form is there, go to it.
  const jumped = useRef(false);
  useEffect(() => {
    if (!ready || view !== "overview" || jumped.current || window.location.hash !== "#add") return;
    jumped.current = true;
    const form = document.getElementById("add");
    form?.scrollIntoView({ block: "start" });
    form?.querySelector<HTMLInputElement>("input[inputmode=decimal]")?.focus({ preventScroll: true });
  }, [ready, view]);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            {month ? formatMonth(month) : ""}
            {summary && today ? ` · ${summary.month < monthStart(today) ? "closing" : "total"} balance ${rupees(summary.total_balance)}` : ""}
          </p>
          <h1 className="heading text-4xl leading-tight md:text-[44px]">Money</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setImporting(true)}>
            <Upload size={16} aria-hidden /> Import statement
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setSplitting(true)}>
            <Split size={16} aria-hidden /> Split a bill
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!range}
            onClick={() => range && exportEntries({ start: range.start, end: range.end }).catch((e: Error) => toast(e.message, "error"))}
          >
            <Download size={16} aria-hidden /> Export CSV
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-full bg-surface-2 p-1" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => navigate({ view: v === "overview" ? null : v })}
              className={`min-h-11 rounded-full px-4 text-[13px] font-medium capitalize md:min-h-9 ${view === v ? "bg-segment text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <MonthButton label="Previous month" onClick={() => goMonth(-1)}>
            <ChevronLeft size={18} aria-hidden />
          </MonthButton>
          <span className="min-w-32 text-center text-[13.5px] font-medium">{month ? formatMonth(month) : ""}</span>
          <MonthButton label="Next month" onClick={() => goMonth(1)}>
            <ChevronRight size={18} aria-hidden />
          </MonthButton>
        </div>
      </div>

      {!ready ? (
        <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading money" />
      ) : view === "entries" ? (
        <EntriesView key={month} accounts={accounts} categories={categories} today={today} month={range} />
      ) : view === "reports" ? (
        <ReportsView report={report} />
      ) : (
        <>
          <AccountsRow accounts={accounts} summary={summary} today={today} />
          <SummaryBand summary={summary} today={today} />
          <div className="grid items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex min-w-0 flex-col gap-[18px]">
              <section id="add" className="card scroll-mt-4" aria-labelledby="add-heading">
                <h2 id="add-heading" className="heading mb-3 text-[25px]">
                  Add an entry
                </h2>
                {/* Keyed by month, so its date follows the month on screen. */}
                <EntryForm key={month} accounts={accounts} categories={categories} today={entryDay(today, range)} />
              </section>
              <CategoriesCard categories={categories} />
            </div>
            <div className="flex min-w-0 flex-col gap-[18px]">
              <RecentEntries entries={recent?.items} onOpen={setOpen} />
              <CategoryBars rows={summary?.by_category} />
              <BillsCard
                bills={bills}
                jars={jars}
                splits={splits}
                accounts={accounts}
                categories={categories}
                trips={trips ?? []}
                goals={goals ?? []}
                today={today}
                onSplit={() => setSplitting(true)}
              />
            </div>
          </div>
        </>
      )}

      {accounts && <ImportDialog open={importing} onClose={() => setImporting(false)} accounts={accounts} />}
      {today && <SplitDialog open={splitting} onClose={() => setSplitting(false)} splits={splits} today={today} />}
      {today && accounts && categories && (
        <EntryDialog entry={open} accounts={accounts} categories={categories} today={today} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

/** New entries default to today, or the month's last day when looking at another month. */
function entryDay(today: IsoDate, range: { start: IsoDate; end: IsoDate }): IsoDate {
  if (today >= range.start && today <= range.end) return today;
  return today < range.start ? range.start : range.end;
}

function MonthButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-11 place-items-center rounded-full border border-border bg-surface text-ink-2 hover:text-ink">
      {children}
    </button>
  );
}
