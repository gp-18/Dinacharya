"use client";

import { useState } from "react";

import { Select } from "@/components/ui/select";
import { TimeField } from "@/components/ui/time-field";
import { useNextFree } from "@/lib/api/day";
import { DEFAULT_LENGTH } from "@/lib/day";
import { formatMinutes, formatTime, type IsoDate, minutesBefore } from "@/lib/format";
import { toTime } from "@/lib/timeline";
import { useToday } from "@/lib/use-today";

const LENGTHS = [15, 30, 45, 60, 90, 120, 180];

/** "In Your day at 3:30 pm · reminder at 3:20 pm" */
export const addedAt = (time: string) => `In Your day at ${formatTime(time)} · reminder at ${formatTime(minutesBefore(time))}`;

/** When a new to-do starts and how long it takes: the day's next free time until another one, or none, is picked. */
export function useSlot(date: IsoDate) {
  const [length, setLength] = useState(DEFAULT_LENGTH);
  /** The time someone picked ("" = any time); null while it follows the next free one. */
  const [picked, setPicked] = useState<string | null>(null);
  const free = useNextFree(date)(length);
  const time = picked ?? (free === null ? "" : toTime(free));
  return { date, time, length, suggested: picked === null, setLength, setPicked, body: { time: time || null, est_minutes: time ? length : null } };
}

export function SlotFields({ slot }: { slot: ReturnType<typeof useSlot> }) {
  const { date, time, length, suggested, setLength, setPicked } = slot;
  const today = useToday();
  const past = today !== null && date < today;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-[136px]">
        <TimeField value={time} onChange={setPicked} step={5} placeholder="Any time" aria-label="Start time" />
      </div>
      {time && (
        <div className="w-[116px]">
          <Select value={length} onChange={(v) => setLength(Number(v))} aria-label="How long">
            {LENGTHS.map((m) => (
              <option key={m} value={m}>
                {formatMinutes(m)}
              </option>
            ))}
          </Select>
        </div>
      )}
      {!past && (
        <p className="min-w-0 flex-1 basis-44 text-xs text-muted">
          {!time ? "No time: it stays in the list, with no reminder." : `${suggested ? "Next free time. " : ""}Reminder at ${formatTime(minutesBefore(time))}.`}
        </p>
      )}
    </div>
  );
}
