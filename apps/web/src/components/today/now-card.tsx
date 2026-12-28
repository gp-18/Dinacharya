"use client";

import { CalendarClock, Play, Sunrise } from "lucide-react";
import Link from "next/link";

import { CheckButton } from "@/components/ui/check-button";
import { toast } from "@/components/ui/toast";
import { useProfile } from "@/lib/api/profile";
import { useTimeBlocks } from "@/lib/api/today";
import { useTodos, useUpdateTodo } from "@/lib/api/todos";
import { formatTime, type IsoDate } from "@/lib/format";
import { inMinutes, nowState } from "@/lib/now";
import { nowMinutes } from "@/lib/sky";
import { useNow } from "@/lib/use-now";

const clock = (minutes: number) => formatTime(`${Math.floor(minutes / 60)}:${minutes % 60}`);

/** As tall as the card with nothing on, so the sky under it doesn't jump when the day loads. */
export function NowSkeleton() {
  return <div className="card h-[244px] animate-pulse sm:h-[194px]" aria-hidden />;
}

/** Now (top of Today): what's on, what's next, today's top three and one button to focus. */
export function NowCard({ today }: { today: IsoDate }) {
  const now = useNow();
  const { data: profile } = useProfile();
  const todos = useTodos(today);
  const blocks = useTimeBlocks(today);
  const update = useUpdateTodo();
  if (!now || !todos.data) return <NowSkeleton />;

  const minute = nowMinutes(profile?.timezone, now);
  const s = nowState(todos.data.items, blocks.data ?? [], minute);
  const items = todos.data.items;
  const focusHref = s.focusTodo ? `/focus?todo=${s.focusTodo}` : "/focus";
  const toggle = (id: string) => {
    const todo = items.find((t) => t.id === id);
    if (todo) update.mutate({ todo, body: { done: !todo.done } }, { onError: (e) => toast(e.message, "error") });
  };

  return (
    <section className="card card-lift flex flex-col gap-3" aria-labelledby="now-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="now-h" className="heading text-[25px]">
          Now
        </h2>
        <Link href={focusHref} className="btn btn-primary min-h-11">
          <Play size={15} aria-hidden /> Start focus
        </Link>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <p className="flex items-start gap-2 rounded-[14px] bg-surface-2 px-3 py-2.5 text-[14px]">
          <CalendarClock size={16} aria-hidden className="mt-0.5 shrink-0 text-primary" />
          {s.current ? (
            <span>
              <span className="font-semibold">{s.current.title}</span>
              <span className="text-ink-2"> · until {clock(s.current.until ?? s.current.at)}</span>
            </span>
          ) : (
            <span className="text-ink-2">Nothing scheduled right now</span>
          )}
        </p>
        <p className="flex items-start gap-2 rounded-[14px] bg-surface-2 px-3 py-2.5 text-[14px]">
          <span aria-hidden className="mt-0.5 shrink-0 text-[12px] font-semibold text-muted">NEXT</span>
          {s.next ? (
            <span>
              <span className="font-semibold">{s.next.title}</span>
              <span className="text-ink-2">
                {" "}
                · {clock(s.next.at)}, {inMinutes(s.next.at - minute)}
              </span>
            </span>
          ) : (
            <span className="text-ink-2">Nothing else timed today</span>
          )}
        </p>
      </div>

      {s.top.length ? (
        <div>
          <h3 className="eyebrow text-violet-ink">Top three</h3>
          <ul>
            {s.top.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <CheckButton checked={t.done} label={`${t.done ? "Untick" : "Tick"} ${t.title}`} onToggle={() => toggle(t.id)} cheer="Nice!" />
                <span className={`min-w-0 flex-1 text-[14.5px] font-medium ${t.done ? "text-muted line-through" : ""}`}>{t.title}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Link href="/plan-day" className="flex min-h-11 items-center gap-2 rounded-[14px] border border-dashed border-border px-3 text-[14px] text-ink-2 hover:text-ink">
          <Sunrise size={16} aria-hidden className="text-amber" /> No top three yet · Plan my day in 2 minutes
        </Link>
      )}
    </section>
  );
}
