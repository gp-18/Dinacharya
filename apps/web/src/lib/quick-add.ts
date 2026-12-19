import type { QuickAddPreview } from "@/lib/api";

import { formatDay, formatNumber, formatTime, type IsoDate } from "./format";

const KIND_LABEL: Record<QuickAddPreview["kind"], string> = {
  todo: "To-do",
  inbox: "Inbox",
  habit: "Habit",
  bill: "Bill",
  event: "Event",
  expense: "Expense",
  note: "Note",
};

/** The phase that builds each kind's real home; until then it waits in the Inbox. */
const ARRIVES_IN: Partial<Record<QuickAddPreview["kind"], string>> = {
  habit: "Habits arrive in phase 9",
  bill: "Bills arrive in phase 7",
  event: "Events arrive in phase 6",
  expense: "Money arrives in phase 7",
  note: "Notes arrive in phase 8",
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}

/** "Every day", "Every 3 days", "Every Mon, Wed, Fri", "Every month on the 5th", "Every year". */
export function repeatText(preview: Pick<QuickAddPreview, "rrule" | "weekdays" | "day_of_month">): string | null {
  const rule = Object.fromEntries((preview.rrule ?? "").split(";").map((part) => part.split("=")));
  switch (rule.FREQ) {
    case "DAILY":
      return rule.INTERVAL ? `Every ${rule.INTERVAL} days` : "Every day";
    case "WEEKLY": {
      const days = preview.weekdays;
      if (days.join() === "1,2,3,4,5") return "Every weekday";
      if (days.join() === "6,7") return "Every weekend";
      return `Every ${days.map((d) => DAY_NAMES[d - 1]).join(", ")}`;
    }
    case "MONTHLY":
      return preview.day_of_month ? `Every month on the ${ordinal(preview.day_of_month)}` : "Every month";
    case "YEARLY":
      return "Every year";
    default:
      return null;
  }
}

export type PreviewSummary = { kind: string; details: string[]; destination: string };

/** What the quick-add preview shows: the kind, the parsed details and where it will be saved. */
export function summarise(preview: QuickAddPreview, today: IsoDate): PreviewSummary {
  const details = [
    preview.amount !== null ? `₹${formatNumber(preview.amount)}` : null,
    repeatText(preview),
    preview.date ? (preview.date === today ? "Today" : formatDay(preview.date)) : null,
    preview.time ? formatTime(preview.time) : null,
    preview.method ? preview.method.toUpperCase() : null,
    ...preview.tags.map((tag) => `#${tag}`),
  ].filter((d): d is string => d !== null);

  let destination: string;
  if (preview.saves_as === "todo") {
    destination = `Saves as a to-do for ${preview.date && preview.date !== today ? formatDay(preview.date) : "today"}.`;
  } else if (preview.kind === "inbox") {
    destination = "No date, so it goes to your Inbox.";
  } else {
    destination = `Goes to your Inbox for now. ${ARRIVES_IN[preview.kind] ?? ""}`.trim();
  }
  return { kind: KIND_LABEL[preview.kind], details, destination };
}
