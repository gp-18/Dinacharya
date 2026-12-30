import type { MoodOverview } from "@/lib/api";
import type { IsoDate } from "@/lib/format";
import { moodBg, moodLabel } from "@/lib/wellbeing";

type Day = MoodOverview["week"]["days"][number];

const weekday = (iso: IsoDate, style: "narrow" | "short") =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: style, timeZone: "UTC" });

/**
 * This week's moods, one cell a day. The only place the week strip is drawn: Today's mood
 * card (compact) and the Journal (with the mood word in each cell) both use it.
 */
export function MoodWeek({ days, today, compact = false }: { days: Day[]; today?: IsoDate; compact?: boolean }) {
  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="This week's moods">
      {days.map((d) => (
        <li key={d.date} className="flex flex-col items-center gap-1">
          <span
            className={`flex w-full items-center justify-center rounded-md text-[11px] font-semibold text-cell-on-mark ${compact ? "h-6" : "h-7"} ${moodBg(d.mood)} ${
              d.date === today ? "ring-2 ring-ink/30" : ""
            }`}
            title={moodLabel(d.mood) ?? "No mood"}
          >
            {compact ? "" : (moodLabel(d.mood) ?? "")}
          </span>
          <span className="text-[11px] text-muted">{weekday(d.date, compact ? "narrow" : "short")}</span>
        </li>
      ))}
    </ol>
  );
}
