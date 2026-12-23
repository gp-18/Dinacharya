"use client";

import { FileUp, GraduationCap } from "lucide-react";
import { useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import type { PrepBoard, PrepTrack } from "@/lib/api";
import { importPrep, usePrepBoard, useStarterTopics } from "@/lib/api/prep";
import { useProfile } from "@/lib/api/profile";
import { daysBetween, formatDay, formatMinutes, type IsoDate } from "@/lib/format";
import { TRACKS } from "@/lib/prep";
import { useToday } from "@/lib/use-today";
import { useQueryClient } from "@tanstack/react-query";

import { ChecklistCard, CoreCard, MockDialog, MocksCard, PatternsCard, ReviseCard, TodayPrepCard } from "./prep-cards";

/** Interview prep (SPEC 3.7): tracks, revisions, today's prep, patterns, topics and mocks. */
export function PrepView() {
  const today = useToday();
  const board = usePrepBoard();
  const { data: profile } = useProfile();
  const starter = useStarterTopics();
  const [mockOpen, setMockOpen] = useState(false);
  const data = board.data;
  const empty = data !== undefined && data.items.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {profile && (
            <p className="eyebrow">
              Prep goal · {profile.targets.dsa_per_day} DSA a day · {formatMinutes(profile.targets.hld_minutes)} system design every day
            </p>
          )}
          <h1 className="heading text-4xl text-ink md:text-[42px]">Interview prep</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {today && profile && data && <Countdown today={today} date={profile.apply_target_date} readiness={data.readiness} />}
          <ImportButton />
          {data && hasEmptyTopicTrack(data) && (
            <button type="button" className="btn btn-ghost" disabled={starter.isPending} onClick={() => starter.mutate()}>
              Add starter topics
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setMockOpen(true)}>
            Log a mock interview
          </button>
        </div>
      </header>

      {board.isPending || !today ? (
        <div className="card h-80 animate-pulse" aria-busy />
      ) : !data ? (
        <p className="card text-sm text-danger">Couldn&apos;t load prep. {board.error?.message}</p>
      ) : empty ? (
        <EmptyState
          icon={GraduationCap}
          title="Set up your prep"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-primary" disabled={starter.isPending} onClick={() => starter.mutate()}>
                Add starter topics
              </button>
              <ImportButton />
            </div>
          }
        >
          Starter topics fill system design, core CS (OS, networks, DBMS), LLD and Python OOP. Import your DSA list as a CSV with title, pattern, link and
          difficulty columns.
        </EmptyState>
      ) : (
        <>
          <Tiles board={data} hldMinutes={profile?.targets.hld_minutes ?? 60} />
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-5">
              <ReviseCard board={data} today={today} />
              <PatternsCard items={data.items} />
            </div>
            <div className="flex flex-col gap-5">
              <TodayPrepCard board={data} />
              <ChecklistCard board={data} track="hld" />
              <CoreCard board={data} />
              <MocksCard mocks={data.mocks} onLog={() => setMockOpen(true)} />
            </div>
          </div>
        </>
      )}
      {today && <MockDialog open={mockOpen} onClose={() => setMockOpen(false)} today={today} />}
    </div>
  );
}

const hasEmptyTopicTrack = (board: PrepBoard) => board.tracks.some((t) => t.track !== "dsa" && t.total === 0);

function Countdown({ today, date, readiness }: { today: IsoDate; date: IsoDate; readiness: number }) {
  const days = daysBetween(today, date);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-navy px-4 py-2 text-on-navy ring-1 ring-navy-border ring-inset">
      <span className="heading text-3xl text-amber">{Math.max(0, days)}</span>
      <span className="text-xs leading-tight">
        <span className="block font-semibold">{days >= 0 ? "days until you start applying" : "days since you started applying"}</span>
        <span className="block text-nav-ink">
          {formatDay(date)} · readiness {readiness}%
        </span>
      </span>
    </div>
  );
}

function Tiles({ board, hldMinutes }: { board: PrepBoard; hldMinutes: number }) {
  const of = (track: PrepTrack) => board.tracks.find((t) => t.track === track)!;
  const dsa = of("dsa");
  const hld = of("hld");
  const core = of("core");
  const lld = of("lld");
  const tiles = [
    {
      key: "dsa" as const,
      value: `${dsa.done} / ${dsa.total}`,
      note: `${board.dsa_this_week} this week · ${board.revise.length} revision${board.revise.length === 1 ? "" : "s"} due`,
      percent: dsa.percent,
    },
    { key: "hld" as const, value: `${hld.done} / ${hld.total}`, note: `topics · ${formatMinutes(hldMinutes)} a day`, percent: hld.percent },
    { key: "core" as const, value: `${core.percent}%`, note: "OS, networks, DBMS", percent: core.percent },
    { key: "lld" as const, value: `${lld.done} / ${lld.total}`, note: "design problems", percent: lld.percent },
  ];
  return (
    <section aria-label="Prep at a glance" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      {tiles.map((t) => (
        <div key={t.key} className={`min-w-0 rounded-[20px] px-4 py-3.5 ${TRACKS[t.key].tint}`}>
          <span className={`block text-[12.5px] font-semibold ${TRACKS[t.key].ink}`}>{TRACKS[t.key].label}</span>
          <span className="heading mt-1 block truncate text-[30px] leading-tight text-ink">{t.value}</span>
          <span className="mb-2.5 block truncate text-xs text-ink-2">{t.note}</span>
          <ProgressBar percent={t.percent} fill={TRACKS[t.key].fill} label={`${TRACKS[t.key].label}: ${t.percent}%`} />
        </div>
      ))}
      <div className="min-w-0 rounded-[20px] bg-tint-sand px-4 py-3.5">
        <span className="block text-[12.5px] font-semibold text-paper-accent">Prep streak</span>
        <span className="heading mt-1 block truncate text-[30px] leading-tight text-ink">
          {board.streak} {board.streak === 1 ? "day" : "days"}
        </span>
        <span className="mb-2.5 block truncate text-xs text-ink-2">best: {board.best_streak} days</span>
        <ProgressBar percent={board.best_streak ? (board.streak * 100) / board.best_streak : 0} fill="bg-amber" label="Streak against your best" />
      </div>
    </section>
  );
}

function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const { added, skipped } = await importPrep(file);
      toast(`${added} problem${added === 1 ? "" : "s"} added${skipped ? `, ${skipped} skipped` : ""}`);
      await queryClient.invalidateQueries({ queryKey: ["prep"] });
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <>
      <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => input.current?.click()}>
        <FileUp size={16} aria-hidden /> Import DSA CSV
      </button>
    </>
  );
}
