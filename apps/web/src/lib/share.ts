/**
 * Share to Dinacharya (SPEC 3.15): what Android's share menu hands us (title, text, url),
 * read as a payment (UPI / bank / card messages) or kept as a note for the Inbox.
 * Everything stays a preview until the user saves it.
 */

export type Shared = { title?: string | null; text?: string | null; url?: string | null };

export type SharedPayment = { kind: "expense" | "income"; amount: number; merchant: string; text: string };
export type SharedNote = { kind: "note"; text: string };

const MAX_TEXT = 1000; // the Inbox keeps up to 1000 characters

// ₹340, Rs.340.00, Rs 1,250, INR 1,250.50, 340 INR, 340/-
const AMOUNT = [
  /(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d{1,2})?)/i,
  /\b([\d,]+(?:\.\d{1,2})?)\s*(?:₹|rs\b|inr\b|\/-)/i,
];
const INCOME = /\b(credited|received|refund(?:ed)?|deposited|cashback)\b/i;
const EXPENSE = /\b(debited|paid|spent|sent|purchase|payment|withdrawn|charged|txn)\b/i;

// "to VPA swiggy@axis on…", "Paid to Zomato", "at AMAZON on…"; "from Rahul" for money coming in.
const PAYEE = /\b(?:paid\s+to|sent\s+to|to\s+vpa|to|at)\s+([a-z0-9][\w .&@'-]{1,40}?)(?=\s+(?:on|via|ref|upi|using|for|txn|with|by|is)\b|[.,(\n]|\s*$)/i;
const PAYER = /\b(?:received\s+from|from\s+vpa|from)\s+([a-z0-9][\w .&@'-]{1,40}?)(?=\s+(?:on|via|ref|upi|using|in|to|is)\b|[.,(\n]|\s*$)/i;
const NOT_A_NAME = /^(?:your|a\/?c|acct|account|card|bank|ac|you|the)\b/i;

/** All the shared parts as one text, without repeats (apps often send the link twice). */
export function sharedText({ title, text, url }: Shared): string {
  const parts: string[] = [];
  for (const part of [title, text, url]) {
    const clean = part?.trim();
    if (clean && !parts.some((p) => p.includes(clean))) parts.push(clean);
  }
  return parts.join("\n").slice(0, MAX_TEXT);
}

function amountIn(text: string): number | null {
  for (const pattern of AMOUNT) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1].replace(/,/g, ""));
    if (Number.isFinite(value) && value > 0 && value < 10_000_000) return Math.round(value * 100) / 100;
  }
  return null;
}

function tidyName(raw: string | undefined): string {
  if (!raw || NOT_A_NAME.test(raw)) return "";
  const name = raw.includes("@") ? raw.split("@")[0] : raw; // a VPA: swiggy@axis -> swiggy
  return name.replace(/[\s.'-]+$/, "").trim().slice(0, 120);
}

export function parseShared(shared: Shared): SharedPayment | SharedNote {
  const text = sharedText(shared);
  const amount = amountIn(text);
  if (amount === null) return { kind: "note", text };
  const kind = INCOME.test(text) && !EXPENSE.test(text.replace(INCOME, "")) ? "income" : "expense";
  const merchant = tidyName((kind === "income" ? text.match(PAYER) : text.match(PAYEE))?.[1]);
  return { kind, amount, merchant, text };
}
