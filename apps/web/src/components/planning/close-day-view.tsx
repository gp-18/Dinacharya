"use client";

import { ArrowRight, BookOpen, Check, Inbox, ListTodo, Sunrise } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import type { CloseDay } from "@/lib/api";
import { useCloseDay, useSaveCloseDay } from "@/lib/api/planning";
import { formatLongDay, formatMinutes, formatTime } from "@/lib/format";
import { useToday } from "@/lib/use-today";

/** Close the day (SPEC 3.14): move what's left, sort the Inbox, write the journal, see tomorrow's first block. */
export function CloseDayView() {
  const today = useToday();
  const { data, isPending, isError } = useCloseDay(today);

  return (
    <>
      <PageHeader title="Close the day" subtitle={today ? `${formatLongDay(today)} · four small steps, then rest.` : "Four small steps, then rest."} />
      {isError ? (
        <p className="card text-sm text-danger">Couldn’t load today. Try reloading.</p>
      ) : isPending || !today ? (
        <div className="card h-96 animate-pulse" aria-hidden />
      ) : (
        <section className="card flex max-w-[720px] flex-col" aria-label="Close the day checklist">
          <Unfinished day={today} close={data} />
          <Step icon={Inbox} title="Sort the Inbox" done={data.inbox_count === 0}>
            {data.inbox_count === 0 ? (
              <p className="text-[13px] text-ink-2">Inbox zero.</p>
            ) : (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                {data.inbox_count} {data.inbox_count === 1 ? "item" : "items"} waiting.
                <Link href="/inbox" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:text-primary-hover">
                  Sort the Inbox <ArrowRight size={14} aria-hidden />
                </Link>
              </p>
            )}
          </Step>
          <Step icon={BookOpen} title="Journal" done={data.journal_written}>
            {data.journal_written ? (
              <p className="text-[13px] text-ink-2">Written. Well done.</p>
            ) : (
              <Link href="/journal" className="inline-flex min-h-11 items-center gap-1 text-[13px] font-medium text-primary hover:text-primary-hover">
                Write tonight’s journal <ArrowRight size={14} aria-hidden />
              </Link>
            )}
          </Step>
          <Step icon={Sunrise} title="Tomorrow" done={data.tomorrow_first !== null}>
            <p className="text-[13px] text-ink-2">
              {data.tomorrow_first ? (
                <>
                  First up: <span className="font-medium text-ink">{data.tomorrow_first.title}</span> at {formatTime(data.tomorrow_first.time)}
                </>
              ) : (
                "Nothing scheduled yet. Plan tomorrow in the morning."
              )}
            </p>
          </Step>
        </section>
      )}
    </>
  );
}

type StepProps = { icon: typeof Inbox; title: string; done: boolean; children: ReactNode };

function Step({ icon: Icon, title, done, children }: StepProps) {
  return (
    <div className="flex gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
      <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${done ? "bg-tint-sage text-green-ink" : "bg-tint-sky text-blue-ink"}`}>
        {done ? <Check size={18} strokeWidth={2.4} aria-hidden /> : <Icon size={18} strokeWidth={1.8} aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">
          {title}
          {done && <span className="sr-only"> (done)</span>}
        </h2>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

/** Unfinished to-dos: your own are ticked to move by default; goal to-dos get tomorrow's share anyway. */
function Unfinished({ day, close }: { day: string; close: CloseDay }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(close.unfinished.filter((t) => t.source === "own").map((t) => t.id)));
  const [moved, setMoved] = useState<number | null>(null);
  const save = useSaveCloseDay(day);
  // Only what's still unfinished (the list refreshes after a move).
  const chosen = close.unfinished.filter((t) => picked.has(t.id)).map((t) => t.id);
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const move = () =>
    save.mutate(chosen, {
      onSuccess: (r) => {
        setMoved(r.moved);
        toast(`Moved ${r.moved} to tomorrow`);
      },
      onError: (error) => toast(error.message, "error"),
    });

  return (
    <Step icon={ListTodo} title="Move what’s left to tomorrow" done={close.unfinished.length === 0}>
      {moved !== null && <p className="text-[13px] text-green-ink">Moved {moved} to tomorrow.</p>}
      {close.unfinished.length === 0 ? (
        moved === null && <p className="text-[13px] text-ink-2">Everything’s done. Nothing to move.</p>
      ) : (
        <>
          <ul className="mt-1">
            {close.unfinished.map((t) => (
              <li key={t.id} className="flex items-center gap-1">
                <CheckButton checked={picked.has(t.id)} label={`Move “${t.title}” to tomorrow`} onToggle={() => toggle(t.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] break-words text-ink">{t.title}</span>
                  <span className="block text-xs text-muted">
                    {t.source === "goal" ? "From a goal · tomorrow gets its own share" : "Your own"}
                    {t.est_minutes ? ` · ${formatMinutes(t.est_minutes)}` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary mt-2" disabled={chosen.length === 0 || save.isPending} onClick={move}>
            {save.isPending ? "Moving…" : `Move ${chosen.length} to tomorrow`}
          </button>
        </>
      )}
    </Step>
  );
}
