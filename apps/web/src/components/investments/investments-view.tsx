"use client";

import { Lock, RefreshCw, Search, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useIpoApplications, useIpoFeed, useRefreshIpos } from "@/lib/api/ipos";
import { isStale, type Segment, SORTS, type SortKey, type Stage, sortIpos, summarise, type Summary, todayIST } from "@/lib/ipo";
import { useQueryParams } from "@/lib/use-query-params";

import { ApplicationsView } from "./applications-view";
import { ApplyDialog } from "./apply-dialog";
import { IpoCard } from "./ipo-card";
import { IpoRail } from "./ipo-rail";

const VIEWS = ["ipos", "applications"] as const;
type View = (typeof VIEWS)[number];
const SEGMENTS: (Segment | "All")[] = ["SME", "Mainboard", "All"];
const STAGES: (Stage | "Any")[] = ["Any", "Open", "Upcoming", "Closed", "Listed"];

export const DISCLAIMER =
  "GMP is unofficial and unverified, and ₹0 can mean nobody is quoting a price. ‘You may get’ is before tax and charges, applies only if you are allotted shares, and is not guaranteed. Allotment chance is an estimate that changes until bidding closes. Dates are tentative. Not investment advice.";

/** Investments (SPEC 3.17): IPOs with grey market figures, and your own applications. */
export function InvestmentsView() {
  const [params, navigate] = useQueryParams();
  const view: View = params.get("view") === "applications" ? "applications" : "ipos";
  const feed = useIpoFeed();
  const applications = useIpoApplications();
  const refresh = useRefreshIpos();
  const today = todayIST();
  const ipos = useMemo(() => (feed.data?.ipos ?? []).map((i) => summarise(i, today)), [feed.data, today]);
  const mine = applications.data ?? [];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-muted">Investments</p>
          <h1 className="heading text-4xl leading-tight md:text-[44px]">IPOs and grey market</h1>
        </div>
        <div className="flex rounded-full bg-surface-2 p-1" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => navigate({ view: v === "ipos" ? null : v })}
              className={`min-h-11 rounded-full px-4 text-[13px] font-medium md:min-h-9 ${view === v ? "bg-segment text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
            >
              {v === "ipos" ? "IPOs" : `My applications${mine.length ? ` · ${mine.length}` : ""}`}
            </button>
          ))}
        </div>
      </header>

      <UpdateStrip
        updated={feed.data?.updated ?? null}
        failed={feed.data?.failed ?? []}
        busy={refresh.isPending}
        onRefresh={() => refresh.mutate(undefined, { onError: (e) => toast(e.message, "error") })}
      />

      {feed.isError || applications.isError ? (
        <div className="card flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="text-sm text-ink-2">Couldn’t load the IPO list.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              feed.refetch();
              applications.refetch();
            }}
          >
            Try again
          </button>
        </div>
      ) : feed.isPending || applications.isPending ? (
        <div className="grid gap-5 md:grid-cols-2" aria-busy="true" aria-label="Loading IPOs">
          <div className="card h-[640px] animate-pulse" />
          <div className="card h-[640px] animate-pulse" />
        </div>
      ) : view === "applications" ? (
        <ApplicationsView applications={mine} ipos={ipos} today={today} />
      ) : (
        <IpoList ipos={ipos} applications={mine} today={today} />
      )}

      <p className="max-w-4xl text-xs leading-relaxed text-muted">{DISCLAIMER}</p>
    </div>
  );
}

function UpdateStrip({ updated, failed, busy, onRefresh }: { updated: string | null; failed: string[]; busy: boolean; onRefresh: () => void }) {
  const stale = isStale(updated);
  const sites = failed.filter((f) => !f.includes(":"));
  const when = updated
    ? new Date(updated).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
    : null;
  return (
    <div
      className={`flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[var(--radius-tile)] border px-4 py-2.5 text-[13px] ${stale ? "border-paper-border bg-tint-sand text-paper-accent" : "border-border bg-surface text-ink-2"}`}
    >
      <span className="flex items-center gap-2 font-semibold">
        {stale ? <TriangleAlert size={15} aria-hidden /> : <span className="size-2 rounded-full bg-green" aria-hidden />}
        {when ? `Updated ${when}${stale ? " · out of date" : ""}` : "Not updated yet"}
      </span>
      {sites.length > 0 && <span>Didn’t answer: {sites.join(", ")}</span>}
      <span className="flex items-center gap-1.5">
        <Lock size={13} aria-hidden /> Only you can see this page
      </span>
      <button type="button" onClick={onRefresh} disabled={busy} className="ml-auto inline-flex min-h-11 items-center gap-1.5 font-medium text-primary disabled:opacity-60 md:min-h-8">
        <RefreshCw size={14} aria-hidden className={busy ? "animate-spin" : undefined} /> {busy ? "Checking the sites…" : "Refresh now"}
      </button>
    </div>
  );
}

function IpoList({ ipos, applications, today }: { ipos: Summary[]; applications: NonNullable<ReturnType<typeof useIpoApplications>["data"]>; today: string }) {
  const [segment, setSegment] = useState<Segment | "All">("SME");
  const [stage, setStage] = useState<Stage | "Any">("Any");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("expected");
  const [applying, setApplying] = useState<Summary | null>(null);

  const count = (s: Segment | "All") => ipos.filter((i) => s === "All" || i.segment === s).length;
  const shown = sortIpos(
    ipos.filter(
      (i) =>
        (segment === "All" || i.segment === segment) &&
        (stage === "Any" || i.stage === stage) &&
        i.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
    sort,
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-full bg-surface-2 p-1" role="group" aria-label="Segment">
          {SEGMENTS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={segment === s}
              onClick={() => setSegment(s)}
              className={`min-h-11 rounded-full px-4 text-[13px] font-medium md:min-h-9 ${segment === s ? "bg-segment text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
            >
              {s} · {count(s)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <span className="sr-only md:not-sr-only">Stage</span>
          <Select className="field !w-auto" value={stage} onChange={(v) => setStage(v as Stage | "Any")}>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {s === "Any" ? "Any stage" : s}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <span className="sr-only md:not-sr-only">Sort</span>
          <Select className="field !w-auto" value={sort} onChange={(v) => setSort(v as SortKey)}>
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search company</span>
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <input className="field !pl-10" type="search" placeholder="Search company" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {shown.length ? (
          <section aria-label="IPO list" className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] items-start gap-5">
            {shown.map((ipo) => (
              <IpoCard key={ipo.name} ipo={ipo} today={today} application={applications.find((a) => a.ipo_name === ipo.name)} onApply={setApplying} />
            ))}
          </section>
        ) : (
          <EmptyState icon={Search} title={ipos.length ? "Nothing matches" : "No IPOs yet"}>
            {ipos.length ? "Try another segment, stage or name." : "The list fills in after the next update, at 9:41 am or 6:11 pm. Or tap Refresh now."}
          </EmptyState>
        )}
        <IpoRail ipos={ipos} applications={applications} today={today} />
      </div>

      <ApplyDialog ipo={applying} onClose={() => setApplying(null)} />
    </>
  );
}
