/** Small pure helpers for the Money page. */

import type { Entry, MonthSummary } from "@/lib/api";
import { formatMonth, type IsoDate, monthStart } from "@/lib/format";

/** "₹14,860", "₹845.50", "-₹340". Indian grouping. */
export function rupees(value: number, { sign = false } = {}): string {
  const abs = Math.abs(value);
  const text = `₹${abs.toLocaleString("en-IN", { maximumFractionDigits: abs % 1 ? 2 : 0, minimumFractionDigits: abs % 1 ? 2 : 0 })}`;
  if (value < 0) return `-${text}`;
  return sign ? `+${text}` : text;
}

/** How an entry reads in a list: the amount with its sign and tone. */
export function entryAmount(entry: Pick<Entry, "kind" | "amount">): { text: string; tone: "expense" | "income" | "transfer" } {
  if (entry.kind === "income") return { text: rupees(entry.amount, { sign: true }), tone: "income" };
  if (entry.kind === "transfer") return { text: rupees(entry.amount), tone: "transfer" };
  return { text: rupees(-entry.amount), tone: "expense" };
}

/** The line under an entry: "Food · Union Bank", "Union Bank → Cash". */
export function entryMeta(entry: Pick<Entry, "kind" | "account" | "to_account" | "category">): string {
  if (entry.kind === "transfer") return `${entry.account} → ${entry.to_account ?? ""}`;
  return [entry.category ?? "Uncategorised", entry.account].join(" · ");
}

/** Share of a bar for a limit: 0-100, and whether it went over. */
export function barShare(spent: number, limit: number | null, max: number): { percent: number; over: boolean } {
  const base = limit ?? max;
  if (base <= 0) return { percent: 0, over: false };
  return { percent: Math.min(100, Math.round((spent / base) * 100)), over: limit !== null && spent > limit };
}

/** Parses what someone types in an amount box: "1,450", "₹ 340.5". */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}

type AccountMonth = MonthSummary["accounts"][number];

/** What an account's balance is called in the month on screen. */
export function balanceLabel(month: IsoDate, today: IsoDate): string {
  const now = monthStart(today);
  return month < now ? "Closing balance" : month === now ? "Balance now" : "Balance so far";
}

/** Where the month's balance started: "Brought forward ₹1,000", or "Opening ₹5,000" in the
 *  account's first month. Null before that: there was nothing to bring forward. */
export function startedWith(account: Pick<AccountMonth, "first_month" | "brought_forward">, month: IsoDate): string | null {
  if (month < account.first_month) return null;
  return `${month === account.first_month ? "Opening" : "Brought forward"} ${rupees(account.brought_forward)}`;
}

/** "Added in January 2027", for a month before the account was there. */
export const addedIn = (account: Pick<AccountMonth, "first_month">) => `Added in ${formatMonth(account.first_month)}`;
