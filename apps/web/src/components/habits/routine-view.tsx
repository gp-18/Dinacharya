"use client";

import { ArrowLeft, ListChecks } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { Confetti } from "@/components/ui/confetti";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { Habit } from "@/lib/api";
import { useHabitBoard } from "@/lib/api/habits";
import { useRoutines } from "@/lib/api/routines";
import { stepsToday } from "@/lib/routines";
import { useToday } from "@/lib/use-today";

import { CheckCircle } from "./habit-row";

/** Where a habit that ticks itself gets done. */
const PLACE: Partial<Record<Habit["source"], { href: string; label: string }>> = {
  shloka: { href: "/today", label: "Read today’s shloka" },
  journal: { href: "/journal", label: "Open the journal" },
  workout: { href: "/health", label: "Open today’s workout" },
  reading: { href: "/library", label: "Log pages" },
  manifest: { href: "/manifest", label: "Open 3-6-9" },
};

/** One routine as a checklist: everything it asks for today, ticked on one screen (SPEC 3.8). */
export function RoutineView() {
  const id = useSearchParams().get("id");
  const today = useToday();
  const routines = useRoutines();
  const board = useHabitBoard();
  const [seenOpen, setSeenOpen] = useState(false);

  const routine = routines.data?.find((r) => r.id === id);
  const loading = !today || !routines.data || !board.data;
  const steps = routine && today && board.data ? stepsToday(routine, board.data.habits, today) : [];
  const done = steps.filter((h) => h.done_today).length;
  const complete = steps.length > 0 && done === steps.length;
  // Celebrate finishing it here, not opening it already finished.
  if (!loading && steps.length > 0 && !complete && !seenOpen) setSeenOpen(true);

  return (
    <div className="mx-auto flex w-full max-w-[620px] flex-col gap-4">
      <Link href="/habits" className="inline-flex min-h-11 items-center gap-1.5 self-start text-[13px] font-medium text-primary hover:text-primary-hover">
        <ArrowLeft size={15} aria-hidden /> All habits
      </Link>
      {routines.isError || board.isError ? (
        <p className="card text-sm text-danger">Couldn’t load the routine. Try reloading.</p>
      ) : loading ? (
        <div className="card h-80 animate-pulse" aria-busy />
      ) : !routine ? (
        <>
        <h1 className="sr-only">Routine</h1>
        <EmptyState icon={ListChecks} title="That routine is gone" action={<Link href="/habits" className="btn btn-primary">See your habits</Link>}>
          It may have been removed. Its habits are still there.
        </EmptyState>
        </>
      ) : (
        <section className="card relative overflow-hidden" aria-labelledby="routine-h">
          <Confetti burst={complete && seenOpen ? 1 : 0} />
          <h1 id="routine-h" className="heading text-[34px] leading-tight text-ink md:text-[40px]">
            {routine.name}
          </h1>
          <p className="mt-1 text-[13px] text-muted" role="status">
            {steps.length === 0 ? "Nothing in this routine today." : complete ? "All done. Well kept." : `${done} of ${steps.length} done`}
          </p>
          {steps.length > 0 && (
            <div className="mt-3">
              <ProgressBar percent={Math.round((done * 100) / steps.length)} label={`${routine.name} progress`} />
            </div>
          )}
          <ul className="mt-4 flex flex-col gap-1">
            {steps.map((h) => {
              const place = PLACE[h.source];
              return (
                <li key={h.id} className="flex min-h-16 items-center gap-4 border-t border-border py-2 first:border-t-0">
                  <CheckCircle habit={h} today={today} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[16px] break-words ${h.done_today ? "text-muted line-through" : "text-ink"}`}>{h.name}</span>
                    {place && !h.done_today && (
                      <Link href={place.href} className="inline-flex min-h-8 items-center text-[13px] font-medium text-primary">
                        {place.label}
                      </Link>
                    )}
                  </span>
                  <span className="font-mono text-[12px] text-muted" title="Current streak">
                    {h.streak} {h.streak_unit}
                  </span>
                </li>
              );
            })}
          </ul>
          {complete && (
            <Link href="/today" className="btn btn-primary mt-4">
              Go to Today
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
