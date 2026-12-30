"use client";

import { Check, Plus } from "lucide-react";

import { toast } from "@/components/ui/toast";
import type { PlannedTodo, Todo } from "@/lib/api";
import { useNextFree } from "@/lib/api/day";
import { useDeleteTodo, useMakePlanned } from "@/lib/api/todos";
import { todoLength } from "@/lib/day";
import type { IsoDate } from "@/lib/format";
import { toTime } from "@/lib/timeline";

import { addedAt } from "./slot-fields";

/** Puts goal work into a day's to-dos, in the next free time, and takes it out again. */
export function usePick(day: IsoDate) {
  const make = useMakePlanned();
  const drop = useDeleteTodo();
  const nextFree = useNextFree(day);
  const onError = (error: Error) => toast(error.message, "error");
  return {
    busy: make.isPending || drop.isPending,
    /** `date` moves a step planned for another day to this one. */
    add: (work: Pick<PlannedTodo, "kind" | "id" | "title" | "share">, date?: IsoDate) => {
      const start = nextFree(todoLength({ est_minutes: null, share: work.share }));
      const time = start === null ? undefined : toTime(start);
      make.mutate({ work, time, date }, { onSuccess: () => toast(time ? addedAt(time) : "In your to-dos, with no time"), onError });
    },
    remove: (todo: Todo) => drop.mutate(todo, { onSuccess: () => toast("Out of your to-dos. It stays with your goal."), onError }),
  };
}

/** "+ To-dos", "✓ In to-dos" (tap to take it out) or "✓ Done". */
export function PickButton({ title, state, busy, onClick }: { title: string; state: "out" | "in" | "done"; busy: boolean; onClick: () => void }) {
  const Icon = state === "out" ? Plus : Check;
  return (
    <button
      type="button"
      aria-pressed={state !== "out"}
      aria-label={state === "out" ? `To-dos: add ${title}` : state === "in" ? `In to-dos: take out ${title}` : `Done: ${title}`}
      disabled={busy || state === "done"}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[13.5px] font-semibold whitespace-nowrap transition-colors disabled:cursor-default ${
        state === "out" ? "border-primary text-primary enabled:hover:bg-primary enabled:hover:text-on-primary" : "border-transparent bg-tint-sage text-green-ink"
      } ${busy ? "opacity-60" : ""}`}
    >
      <Icon size={15} strokeWidth={2.6} aria-hidden />
      {state === "out" ? "To-dos" : state === "in" ? "In to-dos" : "Done"}
    </button>
  );
}
