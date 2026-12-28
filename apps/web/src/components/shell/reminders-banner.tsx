"use client";

import { BellOff } from "lucide-react";
import Link from "next/link";

import { useReminderHealth } from "@/lib/api/notifications";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { useOnline } from "@/lib/use-online";

/** Shown only when reminders used to go out and have stopped. */
export function RemindersBanner() {
  const { data } = useReminderHealth();
  const now = useNow();
  const online = useOnline();
  const lastRun = data?.last_run_at;
  const shown = online && data?.late && lastRun && now;
  return (
    <div role="status" className={shown ? "" : "sr-only"}>
      {shown && (
        <p className="flex items-center gap-2 rounded-[16px] bg-tint-sand px-4 py-2 text-[13px] text-ink">
          <BellOff size={15} aria-hidden className="shrink-0" />
          <span>
            Reminders have stopped. They last ran {ago(lastRun, now)}.{" "}
            <Link href="/settings" className="font-medium underline">
              See Settings
            </Link>
          </span>
        </p>
      )}
    </div>
  );
}
